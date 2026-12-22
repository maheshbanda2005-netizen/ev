# Project Overview

## Abstract

The rapid growth of electric vehicles has increased the need for reliable battery maintenance, diagnostics and charging infrastructure. **EV Care & Charge** is an integrated EV battery service and charging management platform that connects electric vehicle owners, service centers, technicians, charging station operators, spare-parts suppliers, support agents and platform administrators through a centralized web application.

Customers register their electric vehicles, monitor battery health, book inspection and repair services, track progress, manage warranties, locate charging stations and handle invoices. Service centers manage bookings, technicians, job cards, repairs, spare parts and billing. Charging operators manage stations, chargers and connectors and monitor simulated charging sessions. Administrators verify businesses, oversee users and payments, resolve complaints and monitor the AI models.

Battery analytics combine a scikit-learn SOH regressor, degradation projection, anomaly detection and maintenance recommendations. The prototype supports both real-data sources (BMS/test device/technician) and clearly labelled simulated readings, and all AI output is presented as decision support rather than a certified safety diagnosis.

## Problem statement

EV owners in India often lack a single place to track battery health, find trustworthy service providers, follow a repair transparently and discover charging. Service centers and charging businesses run on disconnected spreadsheets or generic tools, with no shared workflow between owner, workshop, technician and charger operator. Battery diagnostics are opaque, and results are rarely traceable to a reading, model version or data source.

## Objectives

1. Provide one multi-role platform for EV battery service and charging management.
2. Support all EV categories (two/three-wheelers, cars, buses, commercial and fleet) without inventing unknown technical specifications.
3. Let EV owners monitor battery health, book service, track repair progress, charge and pay in one place.
4. Give service centers a complete workflow: requests, technicians, job cards, repairs, inventory, warranties and invoices.
5. Give technicians a focused workspace for inspections, readings and final reports.
6. Let charging operators manage stations and simulated sessions, and let administrators govern the marketplace.
7. Apply AI to estimate SOH, project degradation, detect anomalies and recommend maintenance, while storing model version and data source with every result.
8. Enforce role-based access and per-organization data isolation.

## Scope (implemented)

- Responsive public website and seven role dashboards (customer, service center, technician, charging operator, supplier, support, super admin).
- Multi-tenant organizations (service centers and charging operators), including pending/rejected verification states.
- Vehicle and battery registry, warranties, readings, AI analysis, reports and PDF downloads.
- Nine-stage service workflow with history, notifications, job cards, repairs, spare parts and billing.
- Charging station discovery with an OpenStreetMap map and a simulated charging-session lifecycle with invoicing.
- Simulated payment gateway, invoices, receipts and admin refunds.
- Admin verification, user management, complaints, reports, AI monitoring, audit logs, catalogue and settings.
- Automated backend integration tests and TypeScript checks.

## Out of scope / future work

- Real OCPP/CSMS charger control and live metering.
- Real BMS/CAN hardware adapters.
- Production payment gateway and email/SMS/push services.
- PostgreSQL/Supabase deployment with row-level security.
- Retraining the AI on labelled real-world battery ageing data.
- Mobile apps and offline mode.
- Formal accessibility, load and penetration testing.

## Innovations highlighted

| Innovation | Why it matters |
| --- | --- |
| Battery health history | Compares current and previous condition per vehicle |
| AI degradation forecasting | Estimates future performance and remaining cycles |
| Multi-center management | Connects independent service businesses in isolated tenants |
| Real + simulated diagnostics | Supports both a prototype and real hardware data sources |
| Combined service and charging | One platform for the two main EV needs |
| Digital battery record | Battery identity, service, warranty and report history |
| Smart maintenance reminders | Surfaces recommendations before range loss becomes severe |
| Charging + battery analytics | Ties charging behaviour to battery history |

## Roles

| Role | Responsibility |
| --- | --- |
| Customer | Own EVs, battery health, bookings, charging, payments |
| Center owner | Own service center operations, staff, jobs, inventory, billing |
| Technician | Assigned jobs, inspection, diagnosis, repair documentation |
| Station operator | Own charging stations, chargers, connectors, sessions |
| Spare-parts supplier | Own product catalogue, stock and marketplace orders |
| Support agent | Triage and resolve customer tickets |
| Super admin | Platform-wide verification, governance, reporting |

## Technology

React + TypeScript + Tailwind CSS, Express + TypeScript, SQLite (demo), Python FastAPI + scikit-learn, Leaflet/OpenStreetMap, Recharts, PDFKit.

See [architecture.md](architecture.md), [database-design.md](database-design.md) and [testing.md](testing.md).
