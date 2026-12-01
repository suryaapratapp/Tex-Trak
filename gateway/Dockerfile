FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
ENV PORT=5027
EXPOSE 5027
# Run as the unprivileged user that comes with the Node image, not as root.
USER node
CMD ["node", "src/server.mjs"]
