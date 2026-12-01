FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm ci
CMD ["node", "--inspect=0.0.0.0:9229", "server.js"]
