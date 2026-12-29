export const membersMenu = [
  {
    key: "members",
    label: "Members",
    icon: "users",
    roles: ["admin", "president", "cashier", "collector", "manager", "accountant", "member", "super_admin"],
    children: [
      {
        key: "all_members",
        label: "All Members",
        path: "/members",
        icon: "list",
        roles: ["admin", "president", "manager", "cashier", "accountant", "collector", "super_admin"],
      },
      {
        key: "add_member",
        label: "Add Member",
        path: "/members/add",
        icon: "user-plus",
        roles: ["admin", "super_admin"],  // শুধু admin
      },
      {
        key: "member_ledger",
        label: "Member Dues",
        path: "/members/ledger",
        icon: "book-open",
        roles: ["admin", "president", "manager", "cashier", "accountant", "super_admin"],
      },
      {
        key: "document_vault",
        label: "Document Vault",
        path: "/members/documents",
        icon: "folder-lock",
        roles: ["admin", "president", "manager", "accountant", "super_admin"],
      },
      {
        key: "my_profile",
        label: "My Profile",
        path: "/my-profile",
        icon: "user",
        roles: ["admin", "president", "cashier", "collector", "manager", "accountant", "member", "super_admin"],  // সবাই নিজের প্রোফাইল দেখতে পারে
      },
    ],
  },
];

export default membersMenu;