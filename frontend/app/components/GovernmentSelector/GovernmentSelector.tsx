import React from "react";
import { Link, useLocation, useRouteLoaderData, useSearchParams } from "react-router";
import "./GovernmentSelector.css";
import type { Government } from "../../types/Government";

export default function GovernmentSelector(): React.JSX.Element {
  const { governments } = useRouteLoaderData("root") as { governments: Government[] };
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const selected = searchParams.get("hallitus");

  return (
    <nav className="government-selector">
      <p className="government-selector__title">Hallitus</p>
      <ul>
        {governments.map((government) => {
          const isActive = selected ? government.slug === selected : government.is_current;

          return (
            <li key={government.slug}>
              <Link
                to={{
                  pathname: location.pathname,
                  search: government.is_current ? "" : `?hallitus=${government.slug}`,
                }}
                className={isActive ? "active" : ""}
              >
                <span className="government-selector__name">{government.name}</span>
                <span className="government-selector__dates">
                  {government.start_date_formatted}&ndash;
                  {government.end_date_formatted ?? ""}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="government-selector__note">
        Menneiden hallitusten istumajärjestys on arvio, joka perustuu
        eduskuntaryhmien paikkamääriin.
      </p>
    </nav>
  );
}
