FROM python:3.12-slim AS base

WORKDIR /app

ENV TZ=Europe/Helsinki

RUN apt-get update && apt-get install -y \
    cron \
    bash \
    tzdata \
    util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime \
    && echo $TZ > /etc/timezone

COPY pyproject.toml ./
RUN pip install --upgrade pip && pip install .

FROM base AS development

COPY . .
COPY entrypoint.sh /entrypoint.sh
COPY scripts/ /app/scripts/
RUN chmod +x /entrypoint.sh /app/scripts/*.sh \
    && chmod 0644 /app/scripts/parliament.crontab \
    && cp /app/scripts/parliament.crontab /etc/cron.d/parliament
ENTRYPOINT ["/entrypoint.sh"]

FROM base AS production

COPY . .
COPY entrypoint.sh /entrypoint.sh
COPY scripts/ /app/scripts/
RUN chmod +x /entrypoint.sh /app/scripts/*.sh \
    && chmod 0644 /app/scripts/parliament.crontab \
    && cp /app/scripts/parliament.crontab /etc/cron.d/parliament
ENTRYPOINT ["/entrypoint.sh"]
