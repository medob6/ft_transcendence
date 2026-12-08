export const team = [
  {
    id: "imane",
    letter: "A",
    name: "Imane Joubair",
    initials: "IJ",
    github: "ImaneJb1",
    role: "developer",
  },
  {
    id: "mohamed",
    letter: "B",
    name: "Mohamed Boussetta",
    initials: "MB",
    github: "medob6",
    role: "techLead",
  },
  {
    id: "alae",
    letter: "C",
    name: "Alae Azzaoui",
    initials: "AA",
    github: "AzzaouiAlae",
    role: "developer",
  },
  {
    id: "youness",
    letter: "D",
    name: "Youness Anflous",
    initials: "YA",
    github: "ma1loc",
    role: "productOwner",
  },
  {
    id: "ilyas",
    letter: "E",
    name: "Ilyas Meslakiam",
    initials: "IM",
    github: "meslakiam",
    role: "projectManager",
  },
] as const;

const [imane, mohamed, alae, youness, ilyas] = team;

type TeamMember = (typeof team)[number];

export type Feature = {
  id: string;
  owners: readonly TeamMember[];
};

type FeatureArea = {
  id: string;
  layers: {
    id: string;
    rows: Feature[];
  }[];
};

export const features: FeatureArea[] = [
  {
    id: "shop",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "homePage",
            owners: [alae],
          },
          {
            id: "shopListAndPages",
            owners: [alae],
          },
          {
            id: "searchFiltersAndSort",
            owners: [alae],
          },
          {
            id: "productPageAndPhotoGallery",
            owners: [alae],
          },
          {
            id: "cartPage",
            owners: [alae],
          },
          {
            id: "sellerPageProducts",
            owners: [alae],
          },
          {
            id: "followAShop",
            owners: [alae],
          },
          {
            id: "onlineDot",
            owners: [alae],
          },
          {
            id: "followingAndFollowersPage",
            owners: [alae],
          },
        ],
      },
      {
        id: "server",
        rows: [
          {
            id: "productsApiListFiltersSearch",
            owners: [imane, mohamed],
          },
          {
            id: "redisCache",
            owners: [imane],
          },
          {
            id: "redisHashCart",
            owners: [mohamed, alae],
          },
          {
            id: "currentStockInCartResponses",
            owners: [mohamed, alae],
          },
          {
            id: "sellerProfileApi",
            owners: [imane, mohamed],
          },
          {
            id: "followAndUnfollowApi",
            owners: [imane],
          },
          {
            id: "followersAndFollowingListsApi",
            owners: [mohamed],
          },
        ],
      },
    ],
  },
  {
    id: "selling",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "newAndEditProductForm1To5Photos",
            owners: [alae],
          },
          {
            id: "deleteAProduct",
            owners: [alae],
          },
          {
            id: "ownSellerPage",
            owners: [alae],
          },
          {
            id: "exportProductsCsvAndJson",
            owners: [alae],
          },
          {
            id: "importProductsFromZip",
            owners: [alae],
          },
        ],
      },
      {
        id: "server",
        rows: [
          {
            id: "productCreateEditAndDelete",
            owners: [imane, mohamed],
          },
          {
            id: "productPhotosUpload",
            owners: [imane, ilyas],
          },
          {
            id: "exportProductsCsvJson",
            owners: [imane],
          },
          {
            id: "importProducts",
            owners: [imane],
          },
        ],
      },
    ],
  },
  {
    id: "orders",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "checkoutAddressAndDelivery",
            owners: [youness, alae],
          },
          {
            id: "stripeCardPayment",
            owners: [youness],
          },
          {
            id: "payAgain",
            owners: [youness],
          },
          {
            id: "myOrdersBuyer",
            owners: [youness],
          },
          {
            id: "orderDetailsBuyer",
            owners: [youness],
          },
          {
            id: "salesSeller",
            owners: [youness],
          },
          {
            id: "saleDetailsSellerShipAndDeliver",
            owners: [youness],
          },
        ],
      },
      {
        id: "server",
        rows: [
          {
            id: "ordersApi",
            owners: [mohamed],
          },
          {
            id: "oneOrderSplitBySeller",
            owners: [imane],
          },
          {
            id: "salesApiShipAndDeliver",
            owners: [mohamed],
          },
          {
            id: "deliveryMethodsApi",
            owners: [mohamed],
          },
          {
            id: "stripePaymentIntents",
            owners: [mohamed],
          },
          {
            id: "stripeWebhook",
            owners: [mohamed],
          },
          {
            id: "paymentCheckInTheBackground",
            owners: [mohamed],
          },
          {
            id: "refunds",
            owners: [mohamed],
          },
        ],
      },
    ],
  },
  {
    id: "account",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "logInAndRegister",
            owners: [youness],
          },
          {
            id: "googleLogin",
            owners: [youness],
          },
          {
            id: "twoStepSignIn2fa",
            owners: [youness],
          },
          {
            id: "profileNameAndPhoto",
            owners: [youness],
          },
          {
            id: "apiKeysPage",
            owners: [youness],
          },
          {
            id: "settingsSecurityAndPreferences",
            owners: [youness],
          },
        ],
      },
      {
        id: "server",
        rows: [
          {
            id: "accountsIdentity",
            owners: [mohamed],
          },
          {
            id: "roles",
            owners: [mohamed],
          },
          {
            id: "googleOauth",
            owners: [mohamed],
          },
          {
            id: "profileAndAddressApi",
            owners: [mohamed],
          },
          {
            id: "avatarUpload",
            owners: [mohamed, ilyas],
          },
          {
            id: "apiKeys",
            owners: [imane],
          },
          {
            id: "publicApiWithKeys",
            owners: [imane, alae, ilyas],
          },
        ],
      },
    ],
  },
  {
    id: "admin",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "adminUsersListRoleDelete",
            owners: [youness],
          },
          {
            id: "adminOrders",
            owners: [youness],
          },
        ],
      },
      {
        id: "server",
        rows: [
          {
            id: "adminUsersApiListAndRole",
            owners: [mohamed],
          },
          {
            id: "softDeleteOfUsers",
            owners: [mohamed],
          },
          {
            id: "firstAdminAtStart",
            owners: [mohamed],
          },
          {
            id: "adminOrdersAndRefundsApi",
            owners: [mohamed],
          },
        ],
      },
    ],
  },
  {
    id: "live",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "notificationBell",
            owners: [alae],
          },
          {
            id: "notificationsPage",
            owners: [alae],
          },
          {
            id: "angularSignalrUpdatesNotificationsStockPricesOrdersAndCart",
            owners: [alae],
          },
        ],
      },
      {
        id: "server",
        rows: [
          {
            id: "notificationsApi",
            owners: [imane],
          },
          {
            id: "signalrHub",
            owners: [mohamed],
          },
          {
            id: "liveNotificationSending",
            owners: [imane, alae],
          },
          {
            id: "liveProductAndStockEvents",
            owners: [mohamed],
          },
          {
            id: "liveOrderEvents",
            owners: [mohamed, alae],
          },
          {
            id: "privateCartEvents",
            owners: [alae],
          },
          {
            id: "onlineStatus",
            owners: [mohamed],
          },
        ],
      },
    ],
  },
  {
    id: "platform",
    layers: [
      {
        id: "app",
        rows: [
          {
            id: "headerAndFooter",
            owners: [alae, youness],
          },
          {
            id: "phoneAndArabicLayout",
            owners: [alae, youness],
          },
          {
            id: "threeLanguages",
            owners: [alae, youness],
          },
          {
            id: "buttonsListsAndMenus",
            owners: [alae, youness],
          },
          {
            id: "dialogsAndToasts",
            owners: [alae, youness],
          },
          {
            id: "errorPagesAndLoadingBar",
            owners: [alae],
          },
          {
            id: "privacyPolicyAndTermsOfService",
            owners: [youness],
          },
        ],
      },
      {
        id: "devops",
        rows: [
          {
            id: "dockerComposeOneCommand",
            owners: [ilyas],
          },
          {
            id: "httpsWithNginx",
            owners: [ilyas],
          },
          {
            id: "secretsAndEncryptedKeys",
            owners: [ilyas],
          },
          {
            id: "ciChecks",
            owners: [ilyas],
          },
          {
            id: "backupsAndRestore",
            owners: [ilyas],
          },
          {
            id: "rateLimiting",
            owners: [ilyas],
          },
          {
            id: "swaggerApiDocs",
            owners: [ilyas],
          },
          {
            id: "secretManagerInfisical",
            owners: [ilyas],
          },
          {
            id: "statusPage",
            owners: [ilyas, alae],
          },
        ],
      },
    ],
  },
];
