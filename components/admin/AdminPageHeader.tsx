export function AdminPageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: React.ReactNode }) {
  return <header className="admin-page-header">{eyebrow || description ? <div>{eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}<h1>{title}</h1>{description ? <p>{description}</p> : null}</div> : <div><h1>{title}</h1></div>}{actions ? <div className="admin-actions">{actions}</div> : null}</header>;
}
