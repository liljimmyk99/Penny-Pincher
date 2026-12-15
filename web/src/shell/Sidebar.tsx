import { X } from "lucide-react";
import { NavLink, useMatch } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Brand } from "../components/Brand";
import { AccountMenu } from "./AccountMenu";
import { ADD_ITEM, NAV_ITEMS, type NavItem } from "./navigation";

/** Phones keep the sheet until the tab bar (#335); it still needs a way to add entries. */
const PHONE_ITEMS: readonly NavItem[] = [...NAV_ITEMS, { ...ADD_ITEM, label: "Add entries" }];

/** The phone navigation sheet (below 768px); desktop uses the Dock (#334). */
export function AppSidebar() {
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="offcanvas" className="border-sidebar-border">
      <SidebarHeader className="flex-row items-center gap-0 pt-6 pr-2 pb-0 pl-5">
        <Brand size="sm" />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close navigation"
          className="ml-auto text-sidebar-muted-foreground hover:bg-sidebar-hover hover:text-sidebar-foreground"
          onClick={() => setOpenMobile(false)}
        >
          <X />
        </Button>
      </SidebarHeader>

      <SidebarContent className="px-3.5 pt-7">
        <nav aria-label="Main">
          <SidebarMenu>
            {PHONE_ITEMS.map((item) => (
              <NavItemLink key={item.path} item={item} />
            ))}
          </SidebarMenu>
        </nav>
      </SidebarContent>

      <SidebarFooter className="mx-3.5 mb-3.5 border-t border-sidebar-border p-0 pt-2.5">
        <AccountMenu />
      </SidebarFooter>
    </Sidebar>
  );
}

function NavItemLink({ item: { path, label, Icon } }: { item: NavItem }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const active = useMatch({ path, end: false }) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={label}>
        {/* NavLink sets aria-current="page" on the active item. */}
        <NavLink to={path} onClick={() => isMobile && setOpenMobile(false)}>
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
