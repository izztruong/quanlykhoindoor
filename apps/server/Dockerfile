FROM node:24-bookworm-slim
# Schema engine của Prisma (migrate deploy) cần openssl; ca-certificates để nối TLS tới Neon.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN npx prisma generate
ENV NODE_ENV=production
USER node
EXPOSE 4000
# Cùng thứ tự với `npm start`, thêm `exec` để node nhận SIGTERM khi container dừng.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node --import tsx src/index.ts"]
