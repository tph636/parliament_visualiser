## About This Project

This project is a visualization tool for Finnish Parliament data that aggregates information from the Finnish Parliament's open data API. Documents, data, and images are downloaded from the Finnish Parliament's open data sources and processed using regex patterns to extract relevant information. All this processed data is stored in a PostgreSQL database, allowing for fast specialized queries without needing to access the Parliament's databases directly. The entire setup and data downloading process is automated using Docker containers, which handle the initial data fetching, processing, and database population. The frontend provides an interactive web interface that visualizes this data, allowing users to explore member information, speeches, interjections (välihuudot), and party statistics in an intuitive way. This project is ongoing.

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
   chmod -x generate-template-envs.sh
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
   docker logs parliament_visualiser_data_management_1 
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
