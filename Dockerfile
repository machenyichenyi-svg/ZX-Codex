FROM node:24-bookworm-slim AS build
WORKDIR /src
COPY package*.json tsconfig.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund --prefer-offline
COPY app app
COPY scripts scripts
COPY THIRD_PARTY_NOTICES.txt ./
RUN npm run typecheck && npm run build && test -s 知行.html

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt backend/
RUN --mount=type=cache,target=/root/.cache/pip pip install --disable-pip-version-check -r backend/requirements.txt
COPY backend/*.py backend/*.sql backend/*.js backend/
COPY mobile/brand/icon.png mobile/brand/
COPY --from=build /src/知行.html ./
USER 10001:10001
ENTRYPOINT ["python","backend/container_entry.py"]
CMD ["api"]
