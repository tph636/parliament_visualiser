import { useLoaderData } from "react-router";
import Menu from "../components/Menu/Menu";
import GovernmentSelector from "../components/GovernmentSelector/GovernmentSelector";
import PartyValihuutoChart from "../components/PartyValihuutoChart/PartyValihuutoChart";
import PartySpeechChart from "../components/PartySpeechChart/PartySpeechChart";
import { governmentQuery } from "../api";

export const meta = () => [
  { title: "Puolueet – Välihuuto" },
  { name: "description", content: "Vertaile puolueiden välihuutoja ja puheenvuoroja eri hallitusten aikana." },
  { property: "og:title", content: "Puolueet – Välihuuto" },
  { property: "og:description", content: "Vertaile puolueiden välihuutoja ja puheenvuoroja eri hallitusten aikana." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
];

export const loader = async ({ request }: { request: Request }) => {
  const baseURL = process.env.INTERNAL_BACKEND_API_URL;
  const query = governmentQuery(request);

  const [valihuudotRes, speechesRes] = await Promise.all([
    fetch(`${baseURL}/api/party/valihuudot${query}`),
    fetch(`${baseURL}/api/party/speeches${query}`)
  ]);

  // Data may not be ready yet during the first initialization
  const valihuudot = valihuudotRes.ok ? await valihuudotRes.json() : [];
  const speeches = speechesRes.ok ? await speechesRes.json() : [];

  return { valihuudot, speeches };
};


export default function Index() {

  const { valihuudot, speeches } = useLoaderData() as {
    valihuudot: Party[];
    speeches: Party[];
  };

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
        <PartyValihuutoChart parties={valihuudot} />
        <PartySpeechChart parties={speeches} />
      </div>
    </div>
  );
}


