FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY email_templates ./email_templates
COPY models ./models
RUN npm run build && npm prune --omit=dev
# uploads go here; a new volume takes this owner
RUN mkdir -p /data/files && chown node:node /data/files
USER node
CMD ["node", "dist/index.js"]
