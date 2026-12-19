FROM node:22-alpine
WORKDIR /srv
COPY package.json package-lock.json ./
RUN npm ci
COPY app ./app
COPY tsconfig.json ./
EXPOSE 4000
CMD ["npx", "tsx", "app/server.ts"]
