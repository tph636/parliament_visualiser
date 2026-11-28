import Menu from "../components/Menu/Menu";

export const meta = () => [
  { title: "Tietoa sivustosta – Välihuuto" },
  { name: "description", content: "Tietoa Välihuuto-sivustosta, sen tietolähteistä ja tietojen luotettavuudesta." },
  { property: "og:title", content: "Tietoa sivustosta – Välihuuto" },
  { property: "og:description", content: "Tietoa Välihuuto-sivustosta, sen tietolähteistä ja tietojen luotettavuudesta." },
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
      </div>
      <div className="main-content__content">

        <div style={{
            backgroundColor: "white",
            boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
            border: "1.5px solid #dcdad6",
            lineHeight: 1.6,
            padding: 30,
          }}>
          <p>
            Email: valihuuto.raft613@passinbox.com
          </p>
        </div>

      </div>
    </div>
  );
}
