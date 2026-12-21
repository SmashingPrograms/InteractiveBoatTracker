# Application Stack

| Technology | What it does / likely reason chosen |
|---|---|
| **React + TypeScript** | Builds the frontend; TypeScript helps catch mistakes in data and component usage. |
| **Vite** | Runs the frontend development server and builds it for deployment. |
| **Tailwind CSS 4** | Styles the interface using utility classes. |
| **React Konva / Konva** | Draws the marina image and interactive boat markers on a canvas. |
| **TanStack Query** | Fetches and caches backend data, such as boat listings and maps. |
| **Zustand** | Stores shared frontend state, such as login, selected map, and open dialogs. |
| **Python + FastAPI** | Provides the backend API, with automatically generated API documentation. |
| **SQLAlchemy + Pydantic** | SQLAlchemy handles database access; Pydantic validates API inputs and outputs. |
| **SQLite currently; PostgreSQL configured by default** | The running preview uses `backend/test.db`. PostgreSQL appears intended for the deployed app. |
| **Alembic** | Manages database schema migrations. |
| **JWT + Passlib/bcrypt** | Handles login tokens and password hashing. |
| **Pytest, Vitest, Testing Library, Playwright** | Backend, frontend, and browser testing tools represented in the repo; some test setup remains incomplete. |

Overall, it’s a conventional React/Python application with a custom canvas for boat placement. These reasons are inferred from the code, rather than documented design decisions.
