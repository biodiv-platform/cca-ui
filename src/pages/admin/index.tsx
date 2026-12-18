import { authorizedPageSSP } from "@components/auth/auth-redirect";
import AdminComponent from "@components/pages/admin";
import { Role } from "@interfaces/custom";

const AdminPage = () => <AdminComponent />;

export const getServerSideProps = async (ctx) => {
  const redirect = authorizedPageSSP([Role.Admin], ctx);
  return redirect || { props: {} };
};

export default AdminPage;
