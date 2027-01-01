import {
  Header,
  HeaderContainer,
  HeaderMenuButton,
  HeaderMenuItem,
  HeaderName,
  HeaderNavigation,
  HeaderSideNavItems,
  SideNav,
  SideNavItems
} from "@carbon/react";
import {
  Analytics,
  DataBackup,
  Home,
  Receipt,
  Tag,
  Wallet
} from "@carbon/react/icons";
import { MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router";

const links = [
  { path: "/", label: "Home" },
  { path: "/savings", label: "Savings" },
  { path: "/analytics", label: "Analytics" },
  { path: "/budget", label: "Budget" },
  { path: "/categories", label: "Categories" },
  { path: "/logs", label: "Logs" },
  { path: "/data", label: "Data" }
];

const mobileTabs = [
  { path: "/", label: "Home", Icon: Home },
  { path: "/analytics", label: "Stats", Icon: Analytics },
  { path: "/budget", label: "Budget", Icon: Wallet },
  { path: "/categories", label: "Tags", Icon: Tag },
  { path: "/logs", label: "Logs", Icon: Receipt },
  { path: "/data", label: "Data", Icon: DataBackup }
];

export const AppHeader = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const go = (path: string, closeNav?: () => void) => (ev: MouseEvent) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    ev.preventDefault();
    navigate(path);
    closeNav?.();
  };

  return (
    <>
      <div className="desktop-header-wrap">
        <HeaderContainer
          render={({ isSideNavExpanded, onClickSideNavExpand }) => {
            const navItems = links.map(({ path, label }) => (
              <HeaderMenuItem
                key={path}
                href={path}
                onClick={go(path)}
                isActive={location.pathname === path}
              >
                {label}
              </HeaderMenuItem>
            ));

            const sideItems = links.map(({ path, label }) => (
              <HeaderMenuItem
                key={path}
                href={path}
                onClick={go(path, onClickSideNavExpand)}
                isActive={location.pathname === path}
              >
                {label}
              </HeaderMenuItem>
            ));

            return (
              <Header aria-label="FinPlin App">
                <HeaderMenuButton
                  aria-label={isSideNavExpanded ? "Close menu" : "Open menu"}
                  onClick={onClickSideNavExpand}
                  isActive={isSideNavExpanded}
                  aria-expanded={isSideNavExpanded}
                />
                <HeaderName href="/" prefix="" onClick={go("/")}>
                  FinPlin
                </HeaderName>
                <HeaderNavigation aria-label="FinPlin Navigation">
                  {navItems}
                </HeaderNavigation>
                <SideNav
                  aria-label="Side navigation"
                  expanded={isSideNavExpanded}
                  onSideNavBlur={onClickSideNavExpand}
                  isPersistent={false}
                  onOverlayClick={onClickSideNavExpand}
                >
                  <SideNavItems>
                    <HeaderSideNavItems>{sideItems}</HeaderSideNavItems>
                  </SideNavItems>
                </SideNav>
              </Header>
            );
          }}
        />
      </div>

      <nav className="bottom-nav" aria-label="Bottom Navigation">
        {mobileTabs.map(({ path, label, Icon }) => {
          const active = location.pathname === path;
          return (
            <button
              key={path}
              type="button"
              className={`bottom-nav__item ${
                active ? "bottom-nav__item--active" : ""
              }`}
              onClick={() => navigate(path)}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
