# ÉCHO — Wear Your Own Story
# Works on any container host (Railway, Fly.io, a VPS, Docker locally).
#
# Run:
#   docker build -t echo-fashion .
#   docker run -d -p 3001:3001 -v echo-data:/app/data -e PUBLIC_URL=https://yourdomain.com --name echo echo-fashion

FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY package.json ./
COPY server.js ./
COPY public ./public
COPY scripts ./scripts

RUN mkdir -p /app/data

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health > /dev/null || exit 1

CMD ["node", "server.js"]
