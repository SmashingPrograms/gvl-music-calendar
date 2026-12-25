FROM node:22-slim AS ui
WORKDIR /work
COPY package*.json ./
RUN npm ci
COPY src src
COPY vite.config.js index.html ./
RUN npm run build

FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m calendar && mkdir instance && chown calendar instance
COPY app.py events.py schema.sql ./
COPY --from=ui /work/dist dist
USER calendar
EXPOSE 5050
CMD ["waitress-serve","--listen=0.0.0.0:5050","--call","app:create_app"]
