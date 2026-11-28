## About This Project

This project is a visualization tool for Finnish Parliament data that aggregates information from the Finnish Parliament's open data API. Documents, data, and images are downloaded from the Finnish Parliament's open data sources and processed using regex patterns to extract relevant information. All this processed data is stored in a PostgreSQL database, allowing for fast specialized queries without needing to access the Parliament's databases directly. The entire setup and data downloading process is automated using Docker containers, which handle the initial data fetching, processing, and database population. The frontend provides an interactive web interface that visualizes this data, allowing users to explore member information, speeches, interjections (välihuudot), and party statistics in an intuitive way. This project is ongoing.

### Governments

Data is organized by government (hallitus). The supported governments and their official term dates are configured in `data_management/db_ops/governments.py`; adding an older government there automatically extends downloads and rosters to cover it. Out of the box the following are included:

| Government | Term |
|---|---|
| Rinteen hallitus | 6.6.2019–10.12.2019 |
| Marinin hallitus | 10.12.2019–20.6.2023 |
| Orpon hallitus | 20.6.2023– |

Visitors choose the government in the sidebar, and all data — member rosters, speeches, interjections, and party statistics — reflects the selection. Member lists include every MP who served during the government's term (including mid-term replacements). The seating plan shows the chamber composition on the day the government took office for every government: a party-based plan (parties in their left-to-right chamber order, band sizes matching the seat counts) without individual members.

### Automation

The `data_management` container initializes all data on first start and then keeps it up to date with cron (Europe/Helsinki):

- daily at 04:00 — download new PTK documents, refresh the current seating, fetch newly seated members, process documents not yet in the database, rebuild government rosters, and download missing member pictures
- Sundays at 03:00 — full re-scan of the member table from the open data API

All requests against the Eduskunta open data API are made sequentially with pauses in between; documents already downloaded and processed are never fetched or parsed twice.

### Data sources and deprecation notice

The data pipeline uses Eduskunta's official open data:

- Member, seating and government data: `https://avoindata.eduskunta.fi/api/v1/...` (JSON/XML)
- PTK plenary minutes (PDF): Eduskunta's public document store (`eduskunta-avoindata-documents-prod` S3 bucket)
- Member pictures: `https://avoindata.eduskunta.fi/attachment/member/pictures/...`

**Deprecation notice:** the legacy `avoindata.eduskunta.fi` API used by `data_management` is expected to be shut down around the end of 2026, when Eduskunta moves to its new open data API. When that happens, the download and parsing scripts in `data_management/db_ops/` and `data_management/asset_tools/` need to be migrated to the new API. The database schema, backend and frontend are independent of this and will keep working once the pipeline is migrated.

# Docker Setup Guide

This guide will help you set up and use the Docker environment for this project.

## Prerequisites

Before you begin, ensure you have the following installed on your system:

- [Docker](https://docs.docker.com/get-docker/)
- [Docker Compose](https://docs.docker.com/compose/install/)


## Setup and Usage Instructions


1. **Clone the Repository:**

   ```bash
   git clone git@github.com:tph636/parliament_visualiser.git
   ```


2. **Create Environment Files:**
   ```bash
   chmod +x generate-template-envs.sh
   ./generate-template-envs.sh
   ```
   
3. **Build and Start the Containers:**

   Build and start development:

   ```bash
   docker compose -f compose.dev.yaml up --build -d
   ```

   Build and start production:

   ```bash
   docker compose -f compose.prod.yaml up --build -d
   ```


4. **Wait for the setup/download**

   You can follow the initialization via logs:

   ```bash
   docker logs parliament_visualiser-data_management-1
   ```

5. **Connect to the site**

   Development environment:

   ```bash
   localhost:3001
   ```

   Production environment:

   ```bash
   <site IP/domain>
   ```
