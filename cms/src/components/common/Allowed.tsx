import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { pageAccess } from "../../config/access";

/** Shows its content only to staff who hold the permission (or any one of several). The backend checks it again. */
export function Can({ do: permission, children }: { do: string | string[]; children: ReactNode }) {
  const { hasAny } = useAuth();
  return hasAny([permission].flat()) ? <>{children}</> : null;
}

/** A link that is left out for staff who cannot open the page. */
export function AllowedLink(props: LinkProps) {
  const { hasAny } = useAuth();
  const needed = pageAccess(String(props.to));
  return needed.length && !hasAny(needed) ? null : <Link {...props} />;
}

/** An editor page for staff who may only look: everything is shown, nothing can be changed. */
export function EditGate({ permission, children }: { permission: string; children: ReactNode }) {
  const { can } = useAuth();
  if (can(permission)) return <>{children}</>;
  return (
    <>
      <p className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        You can look at this page but not change it. Ask a Super Admin if you need to edit it.
      </p>
      <fieldset disabled className="contents">{children}</fieldset>
    </>
  );
}
