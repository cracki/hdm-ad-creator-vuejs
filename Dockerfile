# Stage 1: Build
FROM node:22-alpine AS build
WORKDIR /app
COPY package-lock.json package.json ./
RUN npm ci --legacy-peer-deps
COPY . .
ARG VITE_API_URL
ARG VITE_GOOGLE_CLIENT_ID
ARG SOURCE_COMMIT
ARG VITE_GIT_COMMIT
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
ENV SOURCE_COMMIT=$SOURCE_COMMIT
ENV VITE_GIT_COMMIT=$VITE_GIT_COMMIT
RUN npm run build \
    && find dist/assets -type f \( -name '*.js' -o -name '*.css' \) -exec gzip -9 -k {} +

# Stage 2: Serve
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
