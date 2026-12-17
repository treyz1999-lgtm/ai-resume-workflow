// Only expose the two labels. The saved description and metadata stay server-side.
export function postingLabel(row:{selectedPosting:unknown;posting:{company:string;role:string}}){
  const snapshot=row.selectedPosting as {company?:string;role?:string}|null;
  return {company:snapshot?.company??row.posting.company,role:snapshot?.role??row.posting.role};
}
