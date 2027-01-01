import { Content, Link } from "@carbon/react";
import { ArrowRight } from "@carbon/react/icons";
import { useNavigate } from "react-router";

export const NotFound = () => {
  const navigate = useNavigate();

  return (
    <Content>
      <h4>404 — Page not found</h4>
      <br />
      <Link
        href="/"
        renderIcon={ArrowRight}
        onClick={(ev) => {
          ev.preventDefault();
          navigate("/");
        }}
      >
        Back to home
      </Link>
    </Content>
  );
};
