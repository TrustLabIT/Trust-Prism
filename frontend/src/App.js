import { useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { fetchMe } from "./store/authSlice";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Library from "./pages/Library";
import Approvals from "./pages/Approvals";
import Upload from "./pages/Upload";
import Versions from "./pages/Versions";
import Published from "./pages/Published";
import TaxonomyModel from "./pages/TaxonomyModel";
import Expired from "./pages/Expired";
import Shares from "./pages/Shares";
import PublicShare from "./pages/PublicShare";
import Users from "./pages/Users";
import Settings from "./pages/Settings";
import RegisterInvoice from "./pages/RegisterInvoice";
import SocialSummary from "./pages/SocialSummary";
import SocialPosts from "./pages/SocialPosts";
import SocialResponses from "./pages/SocialResponses";
import { given, firstPage } from "./utils/menus";

export default function App() {
  const dispatch = useDispatch();
  const user = useSelector((s) => s.auth.user);
  const token = useSelector((s) => s.auth.token);
  const [booting, setBooting] = useState(!!token);

  useEffect(() => {
    if (token && !user) dispatch(fetchMe()).finally(() => setBooting(false));
    else setBooting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a page whose menu this user was not given opens their first page instead
  const home = user ? firstPage(user) : "library";
  const page = (id, element) => <Route path={"/" + id} element={user && !given(user, id) ? <Navigate to="/" replace /> : element} />;

  if (booting) return <div className="empty" style={{ margin: 120 }}>Loading TrustMark…</div>;

  return (
    <Routes>
      <Route path="/s/:token" element={<PublicShare />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route element={user ? <Layout /> : <Navigate to="/login" replace />}>
        <Route index element={home ? <Navigate to={"/" + home} replace /> : <div className="empty"><b>No pages yet</b>Ask a Super Admin to give you access.</div>} />
        {page("library", <Library />)}
        {page("approvals", <Approvals />)}
        {page("shares", <Shares />)}
        {page("upload", <Upload />)}
        {page("versions", <Versions />)}
        {page("published", <Published />)}
        {page("social-summary", <SocialSummary />)}
        {page("social-posts", <SocialPosts />)}
        {page("social-responses", <SocialResponses />)}
        {page("expired", <Expired />)}
        {page("register-invoice", <RegisterInvoice />)}
        <Route path="/users" element={<Users />} />
        <Route path="/settings" element={<Settings />} />
        {page("model", <TaxonomyModel />)}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
