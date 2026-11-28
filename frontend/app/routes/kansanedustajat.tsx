import { useLoaderData } from 'react-router';
import Seatingplan from '../components/Seatingplan/Seatingplan';
import CardList from '../components/CardList/CardList';
import Menu from '../components/Menu/Menu';
import GovernmentSelector from '../components/GovernmentSelector/GovernmentSelector';
import { governmentQuery } from "../api";

export const meta = () => [
  { title: "Kansanedustajat – Välihuuto" },
  { name: "description", content: "Selaa hallituksen kansanedustajia, heidän välihuutojaan ja puheenvuorojaan sekä eduskunnan istumajärjestystä." },
  { property: "og:title", content: "Kansanedustajat – Välihuuto" },
  { property: "og:description", content: "Selaa hallituksen kansanedustajia, heidän välihuutojaan ja puheenvuorojaan sekä eduskunnan istumajärjestystä." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
];

export const loader = async ({ request }: { request: Request }) => {
  const baseURL = process.env.INTERNAL_BACKEND_API_URL;

  const [membersResponse, seatingResponse] = await Promise.all([
    fetch(`${baseURL}/api/member_of_parliament${governmentQuery(request)}`),
    fetch(`${baseURL}/api/seatingplan${governmentQuery(request)}`),
  ]);

  // Data may not be ready yet during the first initialization
  const members = membersResponse.ok ? await membersResponse.json() : [];
  const seating = seatingResponse.ok ? await seatingResponse.json() : [];

  return { members, seating };
};

export default function Index() {

  const { members, seating } = useLoaderData();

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
        <Seatingplan seats={seating} />
        <CardList members={members} />
      </div>

    </div>
  );
}

