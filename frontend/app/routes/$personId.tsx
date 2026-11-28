import { useLoaderData } from "react-router";
import PersonInfo from "../components/PersonInfoBanner/PersonInfoBanner";
import Menu from "../components/Menu/Menu";
import GovernmentSelector from "../components/GovernmentSelector/GovernmentSelector";
import { governmentQuery, memberGovernmentRedirect } from "../api";
import MemberDetails from "../components/MemberDetails/MemberDetails";

export const meta = ({ data }: { data?: { member?: { firstname?: string; lastname?: string; party?: string } } }) => {
  const member = data?.member;
  if (!member?.firstname) {
    return [{ title: "Kansanedustajaa ei löytynyt – Välihuuto" }];
  }
  const title = `${member.firstname} ${member.lastname} – Välihuuto`;
  const description = `Kansanedustajan ${member.firstname} ${member.lastname} välihuudot, puheenvuorot ja taustatiedot.`;
  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "profile" },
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
          <MemberDetails member={member} />
        </div>
      </div>
    </>
  );
}
