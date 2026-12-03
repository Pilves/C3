FROM docker.io/library/node:24-alpine
WORKDIR /app

COPY package.json server.js ./ 
COPY data data 
COPY public public

USER node

ENV HOST=0.0.0.0
CMD ["node", "server.js"]
