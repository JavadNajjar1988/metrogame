import os,ctypes,base64,time,json,sys,hashlib,secrets,urllib.request,shutil
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization as ser
from archive import verify
from ctypes import wintypes as w
root=Path(__file__).resolve().parent
keyfile=root/'recovery.dpapi'
class Blob(ctypes.Structure):
    _fields_=[('size',w.DWORD),('data',ctypes.c_void_p)]
def protect(data,encode=False):
    buf=ctypes.create_string_buffer(data)
    src=Blob(len(data),ctypes.addressof(buf))
    dst=Blob()
    fn=ctypes.windll.crypt32.CryptProtectData if encode else ctypes.windll.crypt32.CryptUnprotectData
    if not fn(ctypes.byref(src),None,None,None,None,1,ctypes.byref(dst)): raise ctypes.WinError()
    try: return ctypes.string_at(dst.data,dst.size)
    finally: ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dst.data))

def setup():
    if not keyfile.exists():
        key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
        raw=key.private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.NoEncryption())
        with keyfile.open('xb') as f: f.write(protect(secrets.token_hex(32).encode()+b'\n'+raw,True))
    password,private=protect(keyfile.read_bytes()).split(b'\n',1)
    pub=ser.load_pem_private_key(private,None).public_key().public_bytes(ser.Encoding.PEM,ser.PublicFormat.SubjectPublicKeyInfo)
    (root/'receiver.pem').write_bytes(pub)
    (root/'receiver.htpasswd').write_bytes(b'metro:{SHA}'+base64.b64encode(hashlib.sha1(password).digest())+b'\n')

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args): return None
def fetch(path,password):
    req=urllib.request.Request('https://45.11.186.123:3021/_metro/'+path,
        headers={'Authorization':'Basic '+base64.b64encode(b'metro:'+password).decode()})
    return urllib.request.build_opener(NoRedirect).open(req,timeout=90)

def pull():
    password,private=protect(keyfile.read_bytes()).split(b'\n',1)
    with fetch('status',password) as response: status=json.load(response)
    name=status['archive']
    import re
    if not re.fullmatch(r'live-[0-9]{8}T[0-9]{6}Z.mg',name): raise ValueError('invalid filename')
    dest=root/name
    if not dest.exists():
        temp=dest.with_suffix('.partial')
        with fetch('latest',password) as response,temp.open('wb') as f: shutil.copyfileobj(response,f)
        with temp.open('rb') as f: digest=verify(f,private)
        if digest!=status['digest']: raise ValueError('retry snapshot')
        temp.replace(dest)
        for old in sorted(root.glob('live-*.mg'))[:-30]:
            if time.time()-old.stat().st_mtime>30*86400: old.unlink()
    with dest.open('rb') as f:
        if verify(f,private)!=status['digest']: raise ValueError('bad archive')
    if time.time()-status['time']>600: raise RuntimeError('monitor stale')
    if status['alerts']: raise RuntimeError(', '.join(status['alerts']))
    return name

if __name__=='__main__':
    if sys.argv[1:]==['setup']: setup()
    elif sys.argv[1:]==['recover']:
        latest=sorted(root.glob('live-*.mg'))[-1]
        with latest.open('rb') as f:
            verify(f,protect(keyfile.read_bytes()).split(b'\n',1)[1],sys.stdout.buffer)
    else:
        alert=root/'alert.txt'
        try:
            name=pull()
            alert.unlink(missing_ok=True)
            (root/'last-ok.txt').write_text(time.ctime()+' '+name)
            print(name)
        except Exception as err:
            msg=type(err).__name__+': '+str(err)[:160]
            if not alert.exists() or time.time()-alert.stat().st_mtime>3600:
                alert.write_text(time.ctime()+' '+msg,encoding='utf8')
                if '--task' in sys.argv:
                    import subprocess
                    subprocess.run(['msg.exe',os.getlogin(),'/time:60','هشدار متروگیم؛ وضعیت سرور یا دریافت پشتیبان را بررسی کنید. '+msg],creationflags=subprocess.CREATE_NO_WINDOW)
            raise
