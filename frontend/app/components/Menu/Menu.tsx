import React from "react";
import "./Menu.css";
import { Link, useSearchParams } from "react-router";
import { withGovernmentSearch } from "../../api";

export interface MenuItem {
  name: string;
  path: string;
}

interface MenuProps {
  items: MenuItem[];
  // When given, a "Takaisin" link is shown above the menu items
  backTo?: string;
}

export default function Menu({ items, backTo }: MenuProps): React.JSX.Element {
  const [searchParams] = useSearchParams();

  return (
    <nav className="menu">
      {backTo && (
        <Link className="menu-back" to={withGovernmentSearch(backTo, searchParams)}>
          ← Takaisin
        </Link>
      )}
      <ul>
        {items.map(({ name, path }, index) => (
          <li key={index}>
            <Link to={withGovernmentSearch(path, searchParams)}>{name}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
