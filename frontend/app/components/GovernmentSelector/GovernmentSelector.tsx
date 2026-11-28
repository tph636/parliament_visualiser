import React from "react";
import { Link, useLocation, useRouteLoaderData, useSearchParams } from "react-router";
import "./GovernmentSelector.css";
import type { Government } from "../../types/Government";

type GovernmentSelectorProps = {
  // When given, only these governments are listed. Member pages use this
  // to show only the governments the member sat in parliament during.
  onlySlugs?: string[] | null;
};

export default function GovernmentSelector({ onlySlugs }: GovernmentSelectorProps): React.JSX.Element {
  const { governments } = useRouteLoaderData("root") as { governments: Government[] };
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const selected = searchParams.get("hallitus");

  const visible = onlySlugs
    ? governments.filter((government) => onlySlugs.includes(government.slug))
    : governments;

  return (
    <nav className="government-selector">
      <ul>
        {visible.map((government) => {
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
    </nav>
  );
}
