import { useLoaderData } from "react-router";
import PersonInfo from "../components/PersonInfoBanner/PersonInfoBanner";
import Menu from '../components/Menu/Menu';
import GovernmentSelector from '../components/GovernmentSelector/GovernmentSelector';
import { governmentQuery, memberGovernmentRedirect } from '../api';
import SearchBar from "../components/SearchBar/SearchBar";

export const meta = ({ data }: { data?: { member?: { firstname?: string; lastname?: string } } }) => {
  const member = data?.member;
  const title = member?.firstname
    ? `${member.firstname} ${member.lastname} – Puheenvuorot – Välihuuto`
    : "Puheenvuorot – Välihuuto";
  return [
    { title },
    { name: "description", content: member?.firstname ? `Kansanedustajan ${member.firstname} ${member.lastname} puheenvuorot ja haku niiden sisällöstä.` : "Kansanedustajan puheenvuorot ja haku niiden sisällöstä." },
    { property: "og:title", content: title },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ];
};

export const loader = async ({ params, request }: { params: { personId: string }; request: Request }) => {
  const baseURL = process.env.INTERNAL_BACKEND_API_URL;
  const memberResponse = await fetch(
    `${baseURL}/api/member_of_parliament/${params.personId}${governmentQuery(request)}`
  );

  if (!memberResponse.ok) {
    throw new Response("Not Found", { status: 404 });
  }

  const member = await memberResponse.json();

  const redirectResponse = memberGovernmentRedirect(
    request,
    new URL(request.url).pathname,
    member
  );
  if (redirectResponse) return redirectResponse;

  return { member };
};

export default function MemberPage() {
  const { member } = useLoaderData();

  const menuItems = [
    { name: "Tietoa", path: `/kansanedustaja/${member.person_id}` },
    { name: "Välihuudot", path: `/kansanedustaja/${member.person_id}/välihuudot` },
    { name: "Puheenvuorot", path: `/kansanedustaja/${member.person_id}/puheenvuorot` },
  ];

  return (
    <>
      <PersonInfo member={member} />

      <div className="main-content">
      
        <div className="main-content__menu">
          <Menu items={menuItems} backTo="/kansanedustajat" />
          <GovernmentSelector onlySlugs={member.government_slugs} />
        </div>

        <div className="main-content__content">
          <SearchBar personId={member.person_id} />
        </div>

      </div>
    </>
  );
}