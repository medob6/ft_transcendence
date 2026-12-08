export type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  address: Address | null;
  avatar: { url: string } | null;
  roles: string[];
};

export type Address = {
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
};

export type userProfile = { firstName: string; lastName: string };
