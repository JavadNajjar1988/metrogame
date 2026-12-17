import os,sys,hashlib
from cryptography.hazmat.primitives import serialization,hashes
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers import Cipher,algorithms,modes

oaep=padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=b'metro-v1')

def encrypt(src,out,pub):
    key,iv=os.urandom(32),os.urandom(12)
    header=b'MG01'+iv+serialization.load_pem_public_key(pub).encrypt(key,oaep)
    enc=Cipher(algorithms.AES(key),modes.GCM(iv)).encryptor()
    enc.authenticate_additional_data(header)
    out.write(header)
    while block:=src.read(1024*1024):
        out.write(enc.update(block))
    out.write(enc.finalize()+enc.tag)

def verify(src,priv,out=None):
    header=src.read(400)
    if header[:4]!=b'MG01': raise ValueError('bad header')
    key=serialization.load_pem_private_key(priv,None).decrypt(header[16:],oaep)
    src.seek(-16,2)
    remaining=src.tell()-400
    if remaining<5: raise ValueError('short file')
    dec=Cipher(algorithms.AES(key),modes.GCM(header[4:16],src.read(16))).decryptor()
    dec.authenticate_additional_data(header)
    src.seek(400)
    digest=hashlib.sha256()
    first=True
    while remaining:
        block=src.read(min(remaining,1024*1024))
        if not block: raise ValueError('truncated archive')
        remaining-=len(block)
        plain=dec.update(block)
        if first and plain[:5]!=b'PGDMP': raise ValueError('not a dump')
        first=False
        digest.update(plain)
        if out: out.write(plain)
    dec.finalize()
    return digest.hexdigest()

if __name__=='__main__':
    with open(sys.argv[1],'rb') as src,open(sys.argv[2],'xb') as out:
        encrypt(src,out,open(sys.argv[3],'rb').read())
