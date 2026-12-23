## About This Project

This project is a visualization tool for Finnish Parliament data. All data comes from Eduskunta's official open data API (`https://api.eduskunta.fi`) as structured data — member records, plenary session speeches and interjections (välihuudot) are fetched directly, with no document parsing. The data is stored in a PostgreSQL database, allowing for fast specialized queries without needing to access the Parliament's databases directly. The entire setup and data fetching process is automated using Docker containers, which handle the initial data fetching and database population. The frontend provides an interactive web interface that visualizes this data, allowing users to explore member information, speeches, interjections (välihuudot), and party statistics in an intuitive way. This project is ongoing.

### Governments

Data is organized by government (hallitus). The supported governments and their official term dates are configured in `data_management/db_ops/governments.py`; adding an older government there automatically extends the session backfill and rosters to cover it. Out of the box the following are included:

| Government | Term |
|---|---|
| Rinteen hallitus | 6.6.2019–10.12.2019 |
| Marinin hallitus | 10.12.2019–20.6.2023 |
| Orpon hallitus | 20.6.2023– |

Visitors choose the government in the sidebar, and all data — member rosters, speeches, interjections, and party statistics — reflects the selection. Member lists include every MP who served during the government's term (including mid-term replacements). The seating plan shows the chamber composition on the day the government took office for every government: a party-based plan (parties in their left-to-right chamber order, band sizes matching the seat counts) without individual members.

### Automation

The `data_management` container initializes all data on first start and then keeps it up to date with cron (Europe/Helsinki):

- daily at 04:00 — list the current year's plenary sessions, fetch speeches and välihuudot of any new sessions (one pass per session), reload the seating plans, rebuild government rosters
- Sundays at 03:00 — reload governments and seating plans, rebuild rosters; in the first week of the month also refresh member data (one search request returns every member with full details, so newly elected MPs appear within a month)

Requests against the Eduskunta open data API are made sequentially with pauses in between; sessions already in the database are never fetched twice. A fresh start backfills all configured government years — allow over an hour.

### Data sources

All data comes from Eduskunta's current open data API, `https://api.eduskunta.fi` (no API key required; OpenAPI spec at `/openapi.json`):

- Members: one search request (category `kansanedustaja`) returns every MP ever with full details
- Plenary sessions: listed via search (category `asiakirja`, type `PTK`)
- Speeches: structured `puheenvuoro` entities per session (speaker with person id, timestamp, full text)
- Välihuudot: no entity of their own — extracted from `[...]` brackets inline in the speech texts and linked to the speech they interrupted

Member pictures are not available in this API, so the frontend renders a placeholder portrait.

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


4. **Wait for the initialization**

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
