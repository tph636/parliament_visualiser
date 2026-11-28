import Menu from "../components/Menu/Menu";
import GovernmentSelector from "../components/GovernmentSelector/GovernmentSelector";
import SearchBar from "../components/SearchBar/SearchBar";

export const meta = () => [
  { title: "Puheenvuorot – Välihuuto" },
  { name: "description", content: "Hae eduskunnan puheenvuoroja hakusanalla ja näe välihuudot, jotka esitettiin puheenvuoron aikana." },
  { property: "og:title", content: "Puheenvuorot – Välihuuto" },
  { property: "og:description", content: "Hae eduskunnan puheenvuoroja hakusanalla ja näe välihuudot, jotka esitettiin puheenvuoron aikana." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
];

export default function Index(): JSX.Element {

  const menuItems: MenuItem[] = [
    { name: "Etusivu", path: "/" },
    { name: "Kansanedustajat", path: "/kansanedustajat" },
    { name: "Puolueet", path: "/puolueet" },
    { name: "Puheenvuorot", path: "/puheenvuorot" },
    { name: "Info", path: "/info" },
  ];

  return (
    <div className="main-content">
      <div className="main-content__menu">
        <Menu items={menuItems} />
        <GovernmentSelector />
      </div>
      <div className="main-content__content">
        <SearchBar />
      </div>
    </div>
  );
}
