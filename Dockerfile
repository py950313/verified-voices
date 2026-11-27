# Backend + web for any container host with HTTPS in front (Fly.io, Render, Railway, a VPS with
# Caddy, Cloudflare Tunnel...). Keep /data on a persistent volume: it holds the backend signing key
# (secrets.json) and the SQLite database. Losing secrets.json means rotating the contract's
# verifier_pubkey. Configure with the BEACON_* variables in .env.example; behind the host's proxy set
# BEACON_TRUST_PROXY=1 (2 when a CDN sits in front of that proxy), or visitors share one rate limit.
FROM node:24.18.0-bookworm-slim
WORKDIR /app
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev && npm cache clean --force
COPY server/src server/src
COPY web web
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production BEACON_DATA_DIR=/data PORT=8788
VOLUME /data
EXPOSE 8788
USER node
CMD ["node", "server/src/main.ts"]
