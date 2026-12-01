FROM node:22-alpine
WORKDIR /app
COPY . .
ENV DATABASE_URL=postgresql://<<SPLIT>>postgres:WVOjJL089800@containers-us-west-91.railway.app:7432/railway
CMD ["node", "server.js"]
