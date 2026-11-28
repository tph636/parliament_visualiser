import Menu from "../components/Menu/Menu";
import GovernmentSelector from "../components/GovernmentSelector/GovernmentSelector";

export const meta = () => [
  { title: "Välihuuto – Eduskunnan välihuudot, puheenvuorot ja kansanedustajat" },
  { name: "description", content: "Tutki eduskunnan täysistuntojen välihuutoja, puheenvuoroja ja kansanedustajia hallituksittain. Tiedot perustuvat Eduskunnan avoimeen dataan ja pöytäkirjoihin." },
  { property: "og:title", content: "Välihuuto – Eduskunnan välihuudot, puheenvuorot ja kansanedustajat" },
  { property: "og:description", content: "Tutki eduskunnan täysistuntojen välihuutoja, puheenvuoroja ja kansanedustajia hallituksittain." },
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

        <div
          style={{
            backgroundColor: "white",
            boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
            border: "1.5px solid #dcdad6",
            lineHeight: 1.6,
            padding: 30,
          }}
        >
          <h1>Tervetuloa Välihuutoon!</h1>
          <i>
            "Välihuuto on lyhyt, äänekäs huomautus, jonka kansanedustaja voi esittää
            täysistunnossa toisen kansanedustajan pitämän puheenvuoron aikana."
          </i>
          <p>
            Tutki kansanedustajien välihuutoja, puheenvuoroja ja taustoja. Sivustolta
            löydät myös tietoa edustajien saamista lahjoituksista ja muista
            taustatiedoista. Valitse vasemmalta haluamasi hallitus, jonka istumajärjestystä,
            kansanedustajia ja keskusteluja haluat selata.
          </p>
          <p>
            Sivuston tiedot ovat peräisin Eduskunnan avoimesta tietokannasta sekä
            Eduskunnan pöytäkirjoista ja voi sisältää virheitä.
          </p>
        </div>
      
      </div>
    </div>
  );
}
