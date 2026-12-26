import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./AppShell.css";

interface AppShellProps {
  wide?: boolean;
  children: ReactNode;
}

export function AppShell({ wide = false, children }: AppShellProps) {
  const { isManager, signOut } = useAuth();
  const priceListUrl = import.meta.env.VITE_PRICE_LIST_URL?.trim();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div
          className={`app-header__inner ${wide ? "app-header__inner--wide" : ""}`}
        >
          <Link to="/" className="app-header__brand">
            ফলো-আপ
          </Link>

          <div className="app-header__actions">
            {priceListUrl && (
              <a
                href={priceListUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="app-header__link"
              >
                মূল্য তালিকা ↗
              </a>
            )}
            <button
              type="button"
              className="app-header__signout"
              onClick={() => {
                void signOut();
              }}
            >
              লগ আউট
            </button>
          </div>
        </div>
      </header>

      <main className={`app-main ${wide ? "app-main--wide" : ""}`}>
        {children}
      </main>

      <nav className="app-nav" aria-label="প্রধান মেনু">
        <div
          className={`app-nav__inner ${wide ? "app-nav__inner--wide" : ""}`}
        >
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `app-nav__item ${isActive ? "app-nav__item--active" : ""}`
            }
          >
            আজ
          </NavLink>
          <NavLink
            to="/leads"
            className={({ isActive }) =>
              `app-nav__item ${isActive ? "app-nav__item--active" : ""}`
            }
          >
            সব লিড
          </NavLink>
          <NavLink
            to="/products"
            className={({ isActive }) =>
              `app-nav__item ${isActive ? "app-nav__item--active" : ""}`
            }
          >
            প্রোডাক্ট
          </NavLink>
          {isManager && (
            <NavLink
              to="/team"
              className={({ isActive }) =>
                `app-nav__item ${isActive ? "app-nav__item--active" : ""}`
              }
            >
              টিম
            </NavLink>
          )}
        </div>
      </nav>
    </div>
  );
}
