# Docker

This folder contains Dockerfiles for each microservice and component in the platform.  The provided example `Dockerfile` shows how to build a container image for a Node.js service.  You can replicate and customize it for each service.

```
# Example Dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --production
COPY . .
EXPOSE 4000
CMD ["npm", "start"]
```

To build and run a service:

```sh
cd backend/services/data-ingestion-service
docker build -t data-ingestion-service:latest .
docker run -p 4001:4001 data-ingestion-service:latest
```