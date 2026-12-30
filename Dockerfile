FROM node:24-bookworm-slim AS build
WORKDIR /src
COPY package*.json tsconfig.json ./
RUN npm ci
COPY app app
COPY scripts scripts
COPY THIRD_PARTY_NOTICES.txt ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/*.py backend/*.sql backend/*.js backend/
COPY mobile/brand/icon.png mobile/brand/
COPY --from=build /src/知行.html ./
USER 10001:10001
ENTRYPOINT ["python","backend/container_entry.py"]
CMD ["api"]
