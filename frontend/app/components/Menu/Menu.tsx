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
}

export default function Menu({ items }: MenuProps): React.JSX.Element {
  const [searchParams] = useSearchParams();

  return (
    <nav className="menu">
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
