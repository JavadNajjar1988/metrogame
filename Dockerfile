FROM public.ecr.aws/docker/library/node:22-bookworm-slim
WORKDIR /app
RUN npm install --ignore-scripts --no-save --no-audit --no-fund pg@8.16.3 three@0.187.0 vazirmatn@33.0.3 && mkdir /data && chown node:node /data
COPY . .
ENV METROGAME_DATA_DIR=/data NODE_ENV=production
USER node
HEALTHCHECK --interval=20s --timeout=5s CMD ["node","-e","fetch('http://127.0.0.1:3000/login.html').then(r=>{if(!r.ok)process.exit(1)})"]
CMD ["node","server.mjs"]
