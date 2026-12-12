export type Language = 'ha' | 'en';

export interface Translations {
  appName: string;
  // Auth
  createAccount: string;
  welcomeBack: string;
  authSignUpSubtitle: string;
  authSignInSubtitle: string;
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  registerBtn: string;
  loginBtn: string;
  continueWithGoogle: string;
  orDivider: string;
  alreadyHaveAccount: string;
  dontHaveAccount: string;
  errMissingEmailPass: string;
  errMissingName: string;
  errPasswordMismatch: string;
  verifyEmailTitle: string;
  verifyEmailBodyPrefix: string;
  verifyEmailBodySuffix: string;
  verifyContinueBtn: string;
  checking: string;
  resendVerificationBtn: string;
  useAnotherAccount: string;
  authMethodEmail: string;
  authMethodPhone: string;
  countryCodeLabel: string;
  phoneNumberLabel: string;
  sendOtpBtn: string;
  sendingOtpBtn: string;
  otpLabel: string;
  verifyOtpBtn: string;
  changePhoneNumber: string;
  resendOtpBtn: string;
  errMissingPhone: string;
  errMissingOtp: string;
  otpSentInfoPrefix: string;
  // Nav
  navHome: string;
  navUpdates: string;
  navAcademy: string;
  navCommunities: string;
  navSearch: string;
  navChat: string;
  navNotifications: string;
  navProfile: string;
  newPost: string;
  createPost: string;
  signOut: string;
  // WhatsApp-style Chats, Private DMs, Groups, Channels
  filterAll: string;
  filterPrivate: string;
  filterGroups: string;
  filterChannels: string;
  newPrivateAction: string;
  newGroupAction: string;
  newChannelAction: string;
  searchUnifiedPlaceholder: string;
  askDeepThinkAction: string;
  privateChatLabel: string;
  newPrivateChat: string;
  startPrivateChatHint: string;
  createGroup: string;
  createGroupSub: string;
  groupNameLabel: string;
  groupDescLabel: string;
  selectMembersLabel: string;
  membersWord: string;
  emptyGroupsTitle: string;
  emptyGroupsDesc: string;
  manageMembersBtn: string;
  createChannel: string;
  createChannelSub: string;
  channelNameLabel: string;
  channelDescLabel: string;
  channelReadOnlyHint: string;
  broadcastPlaceholder: string;
  emptyChannelsDesc: string;
  channelsTitle: string;
  communityFeedTitle: string;
  toastGroupCreated: string;
  toastChannelCreated: string;
  // Feed & PostCard
  whatsOnMind: string;
  postAction: string;
  emptyFeedTitle: string;
  emptyFeedDesc: string;
  createFirstPost: string;
  share: string;
  deepThink: string;
  hideInsight: string;
  deepThinkInsightHeader: string;
  analyzingPost: string;
  commentsTitle: string;
  noComments: string;
  commentAsPrefix: string;
  send: string;
  // Create Post Modal
  newPostTitle: string;
  postingAs: string;
  postPlaceholder: string;
  showDraftHelper: string;
  hideDraftHelper: string;
  draftPromptPlaceholder: string;
  draftPostBtn: string;
  thinkingBtn: string;
  cancel: string;
  publish: string;
  // Search
  searchPeoplePlaceholder: string;
  noSearchResultsPrefix: string;
  noSearchResultsHint: string;
  followersWord: string;
  followBtn: string;
  followingBtn: string;
  // Chat & Deep Think
  conversationsTitle: string;
  tapToChat: string;
  deepThinkTitle: string;
  deepThinkTagline: string;
  deepThinkHeaderSub: string;
  deepThinkWelcome: string;
  emptyChatTitlePrefix: string;
  emptyChatHint: string;
  deepThinkTyping: string;
  askDeepThinkPlaceholder: string;
  writeMessagePlaceholder: string;
  fullChat: string;
  deepThinkPanelDesc: string;
  askHighThinkingBtn: string;
  thinkingShort: string;
  answerHeader: string;
  peopleOnAlAmana: string;
  // Notifications
  notificationsTitle: string;
  unreadUpdatesWord: string;
  allCaughtUp: string;
  markAllRead: string;
  noNotifications: string;
  notifNew: string;
  notifLiked: string;
  notifFollowed: string;
  notifCommented: string;
  // Profile & Settings
  postsStat: string;
  followersStat: string;
  followingStat: string;
  editProfile: string;
  editProfileSub: string;
  profilePhotoLabel: string;
  uploadPhotoBtn: string;
  removePhotoBtn: string;
  onlineLabel: string;
  msgSendingLabel: string;
  msgSentLabel: string;
  msgReadLabel: string;
  msgFailedLabel: string;
  msgRetryBtn: string;
  msgCancelSendBtn: string;
  settingsTitle: string;
  aboutApp: string;
  signOutSub: string;
  yourPosts: string;
  noUserPosts: string;
  displayNameLabel: string;
  bioLabel: string;
  save: string;
  saving: string;
  appearanceTitle: string;
  appearanceDesc: string;
  lightLabel: string;
  darkLabel: string;
  languageTitle: string;
  languageDesc: string;
  hausaName: string;
  englishName: string;
  aboutTitle: string;
  aboutBody: string;
  // Toasts
  toastPostPublished: string;
  toastCopiedPrefix: string;
  toastProfileSaved: string;
  toastLanguageChanged: string;
  connectingApp: string;
  // Voice Messages & Audio/Video Calls
  voiceMessageLabel: string;
  recordingVoice: string;
  cancelRecording: string;
  sendVoiceNote: string;
  voiceMicLabel: string;
  voiceTooLargeErr: string;
  micPermissionErr: string;
  camPermissionErr: string;
  audioCallBtn: string;
  videoCallBtn: string;
  incomingAudioCall: string;
  incomingVideoCall: string;
  callingStatus: string;
  connectingCallStatus: string;
  connectedCallStatus: string;
  callEndedStatus: string;
  callDeclinedStatus: string;
  answerCallBtn: string;
  declineCallBtn: string;
  endCallBtn: string;
  muteMicBtn: string;
  unmuteMicBtn: string;
  cameraOffBtn: string;
  cameraOnBtn: string;
  flipCameraBtn: string;
  // Sponsored Posts & VIP Channels
  sponsoredLabel: string;
  manageSponsoredBtn: string;
  sponsoredModalTitle: string;
  sponsoredModalSub: string;
  businessNameLabel: string;
  adHeadlineLabel: string;
  adBodyLabel: string;
  ctaLabelField: string;
  actionUrlLabel: string;
  publishAdBtn: string;
  adStatusActive: string;
  adStatusPaused: string;
  pauseAdBtn: string;
  resumeAdBtn: string;
  deleteAdBtn: string;
  noSponsoredAds: string;
  toastAdPublished: string;
  errInvalidUrl: string;
  adMediaLabel: string;
  adPhotoBtn: string;
  adVideoBtn: string;
  vipBadge: string;
  vipChannelToggleLabel: string;
  vipChannelToggleHint: string;
  vipPriceLabelField: string;
  vipPaymentInfoField: string;
  vipPaymentInfoPlaceholder: string;
  vipLockedTitle: string;
  vipLockedDesc: string;
  vipHowToPayTitle: string;
  vipOpenPaymentLink: string;
  vipCopyPaymentInfo: string;
  vipCopiedToast: string;
  vipWaitingActivation: string;
  vipMessageCreatorBtn: string;
  manageVipBtn: string;
  vipMembersTitle: string;
  vipMembersSub: string;
  grantVipBtn: string;
  revokeVipBtn: string;
  vipActiveBadge: string;
  vipBroadcastHint: string;
  vipSettingsSaved: string;
  vipMemberLimitNote: string;
  vipDaysWord: string;
  vipAutoLockBanner: string;
  vipExpiredTitle: string;
  vipExpiredDesc: string;
  vipExpiredBadge: string;
  vipRenewBtn: string;
  vipSubmitReceiptTitle: string;
  vipAmountPaidLabel: string;
  vipReferenceLabel: string;
  vipNoteLabel: string;
  vipReceiptImageLabel: string;
  vipPickReceiptBtn: string;
  vipChangeReceiptBtn: string;
  vipSubmitReceiptBtn: string;
  vipVerifyingReceiptBtn: string;
  vipReceiptSentToast: string;
  vipReceiptsTab: string;
  vipMembersTab: string;
  vipPendingStatus: string;
  vipApprovedStatus: string;
  vipRejectedStatus: string;
  vipVerdictMatch: string;
  vipVerdictReview: string;
  vipVerdictMismatch: string;
  vipVerdictUnavailable: string;
  vipApproveAndGrantBtn: string;
  vipRejectReceiptBtn: string;
  vipNoReceiptsYet: string;
  vipSafetyTip: string;
  vipErrNeedAmountOrImage: string;
  vipBillingTypeLabel: string;
  vipBillingMonthlyLabel: string;
  vipBillingMonthlyHint: string;
  vipBillingOnceLabel: string;
  vipBillingOnceHint: string;
  vipOnceBadge: string;
  vipLifetimeBanner: string;
  vipLockedOnceDesc: string;
  vipApproveLifetimeBtn: string;
  vipApprovedLifetimeStatus: string;
  vipReceiptSentOnceToast: string;
  // Paid Channels (NGN Paystack) & Creator Earnings
  channelTierLabel: string;
  channelTierFreeLabel: string;
  channelTierPaidLabel: string;
  vipBillingWeeklyLabel: string;
  vipBillingWeeklyHint: string;
  vipWeeklyBadge: string;
  vipMonthlyShort: string;
  vipOnceShort: string;
  priceNgnLabel: string;
  errMinPriceNgn: string;
  creatorBankSectionTitle: string;
  bankNameLabel: string;
  accountNumberLabel: string;
  accountNameLabel: string;
  errBankDetailsRequired: string;
  payAndJoinBtn: string;
  renewAndJoinBtn: string;
  processingPaystackBtn: string;
  verifyingPaystackBtn: string;
  paystackSuccessToast: string;
  paystackEmailLabel: string;
  paystackEmailPlaceholder: string;
  paystackMissingKeyErr: string;
  paystackSecuredNote: string;
  manualTransferToggle: string;
  creatorEarningsTitle: string;
  creatorEarningsSub: string;
  totalPaidMembersLabel: string;
  creatorBalanceLabel: string;
  grossRevenueLabel: string;
  platformFeeNoteLabel: string;
  requestedPayoutTotalLabel: string;
  requestPayoutBtn: string;
  requestingPayoutBtn: string;
  payoutRequestedToast: string;
  errNoPayoutBalance: string;
  saveBankDetailsBtn: string;
  bankDetailsSavedToast: string;
  recentPayoutsTitle: string;
  payoutStatusPending: string;
  payoutStatusPaid: string;
  payoutStatusProcessing: string;
  payoutStatusRejected: string;
  vipAutoLockWeeklyBanner: string;
  vipExpiredWeeklyDesc: string;
  selectBankLabel: string;
  verifyAccountBtn: string;
  verifyingAccountBtn: string;
  accountVerifiedLabel: string;
  autoSplitActiveBadge: string;
  autoSplitPendingBadge: string;
  autoSettledBalanceLabel: string;
  adminPayoutsTitle: string;
  adminPayoutsSub: string;
  adminPayNowBtn: string;
  adminMarkPaidBtn: string;
  adminRejectPayoutBtn: string;
  adminNoPendingPayouts: string;
  payoutProcessingToast: string;
  payoutInstantFailedFallbackToast: string;
  paystackKeysMissingBanner: string;
  paystackKeysMissingSaveNote: string;
  // Chat AI Features (Translate, Transcribe, Summarize)
  translateBtn: string;
  translatingLabel: string;
  translatedToPrefix: string;
  hideTranslationBtn: string;
  transcribeBtn: string;
  transcribingLabel: string;
  transcriptLabel: string;
  hideTranscriptBtn: string;
  summarizeChatBtn: string;
  summarizeShortBtn: string;
  summarizingLabel: string;
  chatSummaryTitle: string;
  summaryMessagesWord: string;
  summaryEmptyErr: string;
  // Room Invite Links (Groups & Channels)
  inviteLinkTitle: string;
  groupInviteReadyTitle: string;
  channelInviteReadyTitle: string;
  inviteLinkDesc: string;
  copyInviteLinkBtn: string;
  shareInviteLinkBtn: string;
  linkCopiedToast: string;
  openRoomBtn: string;
  joiningViaLinkToast: string;
  joinedGroupToast: string;
  joinedChannelToast: string;
  inviteNotFoundErr: string;
  groupFullErr: string;
  shorteningLinkLabel: string;
  // PWA Install
  installAppTitle: string;
  installAppSubtitle: string;
  installAppIosHint: string;
  installAppBtn: string;
  dismissInstallLabel: string;
  installIosModalTitle: string;
  installIosStep1Title: string;
  installIosStep1Desc: string;
  installIosStep2Title: string;
  installIosStep2Desc: string;
  installIosGotItBtn: string;
  installAppProfileSub: string;
  // Real-Time Notifications & Sound
  enableNotificationsTitle: string;
  enableNotificationsDesc: string;
  enableNotificationsBtn: string;
  dismissNotifLabel: string;
  notifRowLabel: string;
  notifRowOnSub: string;
  notifRowOffSub: string;
  notifRowBlockedSub: string;
  notifSoundLabel: string;
  notifSoundOnSub: string;
  notifSoundOffSub: string;
  notifEnabledToast: string;
  notifDisabledToast: string;
  notifBlockedToast: string;
  notifWelcomeBody: string;
  notifNewMessageFromPrefix: string;
  notifNewChannelPostPrefix: string;
  // Photo & Short Video Posts
  photoBtn: string;
  shortVideoBtn: string;
  shortVideosFilter: string;
  photosFilter: string;
  allPostsFilter: string;
  shortVideoDurationHint: string;
  videoTooLongErr: string;
  videoTooLargeErr: string;
  invalidMediaErr: string;
  compressingVideoLabel: string;
  uploadingMediaLabel: string;
  tapToPlayVideo: string;
  loadingVideoLabel: string;
  removeMediaBtn: string;
  deletePostBtn: string;
  confirmDeletePostBtn: string;
  toastPostDeleted: string;
  emptyFilteredMediaTitle: string;
  emptyFilteredMediaDesc: string;
  attachMediaBtn: string;
  chatPhotoLabel: string;
  chatVideoLabel: string;
  chatVideoBtn: string;
  channelVideoBtn: string;
  channelVideoLimitHint: string;
  chatVideoTooLongErr: string;
  channelVideoTooLongErr: string;
  chatVideoTooLargeErr: string;
  storageLargeVideoBlockedErr: string;
  // YouTube Watch & Auto-Embed
  communityPostsSubTab: string;
  youtubeVideosSubTab: string;
  ytTabTitle: string;
  ytTabSubtitle: string;
  ytSearchPlaceholder: string;
  ytSearchBtn: string;
  ytRefreshBtn: string;
  ytAllChannelsChip: string;
  ytNowPlayingLabel: string;
  ytDirectVideoTitle: string;
  ytLoadingLabel: string;
  ytNoVideosTitle: string;
  ytNoVideosDesc: string;
  ytLoadErrorFallback: string;
  ytApiNotEnabledNotice: string;
  ytApiQuotaNotice: string;
  ytRssModeNotice: string;
  // Reels / Vertical Swipe Video Player
  reelsModeBtn: string;
  reelsAutoNextOn: string;
  reelsAutoNextOff: string;
  reelsSwipeHint: string;
  reelsPrevBtn: string;
  reelsNextBtn: string;
  reelsEndReached: string;
  reelsWatchAgain: string;
  reelsMuteBtn: string;
  reelsUnmuteBtn: string;
  // Buy Data (SMEPlug)
  buyDataNavBtn: string;
  buyDataTitle: string;
  buyDataSubtitle: string;
  buyDataTabBuy: string;
  buyDataTabHistory: string;
  walletBalanceLabel: string;
  fundWalletBtn: string;
  fundWalletTitle: string;
  fundWalletAmountLabel: string;
  fundWalletConfirmBtn: string;
  fundWalletExactHint: string;
  fundingWalletLabel: string;
  walletFundedSuccess: string;
  selectNetworkLabel: string;
  selectPlanLabel: string;
  dataPhoneLabel: string;
  phoneNumberPlaceholder: string;
  phoneInvalidErr: string;
  buyDataSubmitBtn: string;
  buyingDataLabel: string;
  buyWithPaystackBtn: string;
  adminDirectSmePlugToggle: string;
  insufficientWalletHint: string;
  paystackMinAmountHint: string;
  refreshPlansBtn: string;
  plansLoadingLabel: string;
  noPlansForNetwork: string;
  smePlugNotConfiguredNotice: string;
  receiptTitle: string;
  receiptRefLabel: string;
  receiptProviderRefLabel: string;
  receiptNetworkLabel: string;
  receiptPlanLabel: string;
  receiptPhoneLabel: string;
  receiptAmountLabel: string;
  receiptStatusLabel: string;
  buyAnotherDataBtn: string;
  txHistoryEmptyTitle: string;
  txHistoryEmptyDesc: string;
  txTypeTopup: string;
  txTypePurchase: string;
  serviceTypeData: string;
  serviceTypeAirtime: string;
  airtimeAmountLabel: string;
  airtimeAmountHint: string;
  buyAirtimeSubmitBtn: string;
  buyingAirtimeLabel: string;
  receiptAirtimeTitle: string;
  buyAnotherAirtimeBtn: string;
  walletRefundedNotice: string;
  // Paid Services Hub (5-in-1)
  servicesHubNavBtn: string;
  servicesHubTitle: string;
  servicesHubSubtitle: string;
  serviceTabBills: string;
  serviceTabProAi: string;
  serviceTabEscrow: string;
  serviceTabVerified: string;
  serviceTabCourses: string;
  payFromWalletBtn: string;
  payViaPaystackBtn: string;
  // Bills & Utilities
  billsElectricityTab: string;
  billsTvTab: string;
  billsExamTab: string;
  billsProviderLabel: string;
  billsPackageLabel: string;
  billsAccountRefLabel: string;
  billsMeterPlaceholder: string;
  billsVerifyBtn: string;
  billsVerifyingBtn: string;
  billsAutoVerifyingHint: string;
  billsLiveVerifiedBadge: string;
  billsServiceFeeLabel: string;
  billsTotalLabel: string;
  billsQueueNotice: string;
  billsMyOrdersTitle: string;
  billsAdminQueueTitle: string;
  billsTokenLabel: string;
  billsDeliverBtn: string;
  billsRefundBtn: string;
  billsOrderSubmittedToast: string;
  // Pro AI Assistant
  proAiTitle: string;
  proAiSub: string;
  proAiPassActiveBanner: string;
  proAiBuyPassBtn: string;
  proAiTaskCv: string;
  proAiTaskAd: string;
  proAiTaskTranslate: string;
  proAiTaskTutor: string;
  proAiPromptPlaceholder: string;
  proAiRunTaskBtn: string;
  proAiRunningLabel: string;
  proAiOutputLabel: string;
  // Verified Blue Badge
  verifiedBadgeTitle: string;
  verifiedBadgeSub: string;
  verifiedActiveLabel: string;
  verifiedMonthlyPlan: string;
  verifiedAnnualPlan: string;
  verifiedGetBtn: string;
  verifiedMemberTag: string;
  // Escrow Marketplace
  escrowTitle: string;
  escrowSub: string;
  escrowBrowseTab: string;
  escrowSellTab: string;
  escrowOrdersTab: string;
  escrowBuyProtectedBtn: string;
  escrowHeldLabel: string;
  escrowShippedLabel: string;
  escrowReleasedLabel: string;
  escrowDisputedLabel: string;
  escrowRefundedLabel: string;
  escrowMarkShippedBtn: string;
  escrowConfirmReleaseBtn: string;
  escrowDisputeBtn: string;
  escrowFeeNote: string;
  // Paid Courses
  coursesTitle: string;
  coursesSub: string;
  coursesBrowseTab: string;
  coursesCreateTab: string;
  coursesEnrollBtn: string;
  coursesEnrolledBadge: string;
  coursesAddLessonBtn: string;
  coursesFeeNote: string;
  coursesUploadVideoBtn: string;
  coursesUploadingVideo: string;
  coursesVideoAttached: string;
  coursesYoutubeDetected: string;
  coursesRemoveVideoBtn: string;
  coursesVideoUrlPlaceholder: string;
  coursesOpenLessonsBtn: string;
  coursesHideLessonsBtn: string;
  coursesCreatorBadge: string;
  coursesNoCoursesYet: string;
  coursesPublishBtn: string;
  coursesTitleLabel: string;
  coursesPriceLabel: string;
  coursesCategoryLabel: string;
  coursesOverviewLabel: string;
  coursesLesson1Header: string;
  coursesCurriculumLabel: string;
  coursesAddNewLessonHeader: string;
  coursesSaveLessonBtn: string;
  coursesOpenExternalVideo: string;
  coursesVideoUploadHint: string;
  coursesLessonsCountLabel: string;
  coursesEnrolledCountLabel: string;
  coursesLongVideoTip: string;
  coursesDriveDetected: string;
  coursesVimeoDetected: string;
  coursesDriveBtn: string;
  coursesDriveConnectBtn: string;
  coursesDriveDisconnectBtn: string;
  coursesDriveUploadNewBtn: string;
  coursesDrivePickExistingBtn: string;
  coursesDriveSearchPlaceholder: string;
  coursesDriveEmpty: string;
  coursesDrivePrivateWarn: string;
  coursesDriveConfirmTitle: string;
  coursesDriveConfirmDesc: string;
  coursesDriveConfirmBtn: string;
  coursesDriveUploadingLabel: string;
  coursesDriveConnectedAs: string;
  adminDriveBadge: string;
  adminDriveCourseHint: string;
  adminDriveAddLessonBtn: string;
  creatorSendEmailDriveBtn: string;
  creatorSendEmailDriveTitle: string;
  creatorSendEmailCourseDesc: string;
  creatorSendEmailChannelDesc: string;
  creatorEmailActionBtn: string;
  creatorCopyAdminEmailBtn: string;
  adminChannelDriveBtn: string;
  adminChannelDriveInsertBtn: string;
  adminChannelDrivePostBtn: string;
  adminDriveStudioBtn: string;
  adminDriveStudioTitle: string;
  adminDriveStudioSub: string;
  adminStudioSelectChannelLabel: string;
  adminStudioVipOnlyFilter: string;
  adminStudioAllChannelsFilter: string;
  adminStudioSearchChannels: string;
  adminStudioNoChannels: string;
  adminStudioCaptionLabel: string;
  adminStudioCaptionPlaceholder: string;
  adminStudioPickFileBtn: string;
  adminStudioUploadPublishBtn: string;
  adminStudioPublishingLabel: string;
  adminStudioSuccessTitle: string;
  adminStudioOpenChannelBtn: string;
  adminStudioExistingTitle: string;
  adminStudioPickChannelFirstErr: string;
  // Friends Privacy & Confirmation System
  friendsTitle: string;
  friendRequestsTitle: string;
  confirmFriendBtn: string;
  deleteRequestBtn: string;
  addFriendBtn: string;
  removeSuggestionBtn: string;
  friendRequestSentBtn: string;
  cancelRequestBtn: string;
  yourFriendsTitle: string;
  findFriendsTitle: string;
  unfriendBtn: string;
  noFriendRequestsHint: string;
  noFriendsYetTitle: string;
  noFriendsYetDesc: string;
  findFriendsBtn: string;
  shareFriendLinkBtn: string;
  friendLinkCopiedToast: string;
  friendRequestSentToast: string;
  friendConfirmedToast: string;
  friendRemovedToast: string;
  friendsOnlyFeedNotice: string;
  friendsOnlyLockedTitle: string;
  friendsOnlyLockedDesc: string;
  notifFriendRequest: string;
  notifFriendAccept: string;
  friendActionErr: string;
  showDismissedSuggestionsBtn: string;
  hiddenByFriendsFeedTitle: string;
  hiddenByFriendsFeedDesc: string;
  // Live Chat Location Map
  liveMapBtn: string;
  liveMapTitle: string;
  liveMapSub: string;
  liveMapPrivacyNote: string;
  liveMapShareBtn: string;
  liveMapStartingBtn: string;
  liveMapStopBtn: string;
  liveMapRefreshGpsBtn: string;
  liveMapCenterPartnerBtn: string;
  liveMapFitBothBtn: string;
  liveMapOpenGoogleMapsBtn: string;
  liveMapDurationLabel: string;
  liveMapDuration15m: string;
  liveMapDuration60m: string;
  liveMapDuration180m: string;
  liveMapPartnerLiveBadge: string;
  liveMapPartnerSharingBanner: string;
  liveMapYouSharingBanner: string;
  liveMapPartnerWaitingTitle: string;
  liveMapPartnerWaitingDesc: string;
  liveMapYouLabel: string;
  liveMapAccuracyLabel: string;
  liveMapDistanceLabel: string;
  liveMapUpdatedLabel: string;
  liveMapJustNow: string;
  liveMapExpiresInLabel: string;
  liveMapGeoUnsupportedErr: string;
  liveMapGeoDeniedErr: string;
  liveMapGeoUnavailableErr: string;
  liveMapMissingKeyErr: string;
  liveMapAuthFailedErr: string;
  liveMapShareStartedToast: string;
  liveMapShareStoppedToast: string;
  navLedger: string;
  adminLedgerNavBtn: string;
}

const HAUSA: Translations = {
  appName: 'USY FX',
  createAccount: 'Ƙirƙiri Asusu',
  welcomeBack: 'Barka da Dawowa',
  authSignUpSubtitle: 'Shiga USY FX domin koyon kasuwanci da haɗuwa da al’umma',
  authSignInSubtitle: 'Shiga asusunka na USY FX',
  fullName: 'Cikakken Suna',
  email: 'Imel (Email)',
  password: 'Kalmar Sirri (Password)',
  confirmPassword: 'Tabbatar da Kalmar Sirri',
  registerBtn: 'YI RAJISTA',
  loginBtn: 'SHIGA',
  continueWithGoogle: 'Shiga da Google',
  orDivider: 'KO',
  alreadyHaveAccount: 'Kana da asusu? Shiga',
  dontHaveAccount: 'Ba ka da asusu? Yi Rajista',
  errMissingEmailPass: 'Ka cika Email da Password.',
  errMissingName: 'Ka rubuta sunanka.',
  errPasswordMismatch: 'Passwords ba su yi daidai ba.',
  verifyEmailTitle: 'Tabbatar da Imel ɗinka',
  verifyEmailBodyPrefix: 'Mun tura hanyar tabbatarwa zuwa',
  verifyEmailBodySuffix: 'Duba inbox ɗinka ka danna link ɗin kafin ka ci gaba.',
  verifyContinueBtn: 'Na Tabbatar — Ci Gaba',
  checking: 'Ana dubawa...',
  resendVerificationBtn: 'Sake Tura Saƙon Tabbatarwa',
  useAnotherAccount: 'Yi amfani da wani asusu',
  authMethodEmail: 'Imel (Email)',
  authMethodPhone: 'Nambar Waya',
  countryCodeLabel: 'Lambar Ƙasa',
  phoneNumberLabel: 'Nambar Waya',
  sendOtpBtn: 'TURA LAMBAR TABBATARWA',
  sendingOtpBtn: 'Ana tura saƙo...',
  otpLabel: 'Lambar Tabbatarwa (OTP)',
  verifyOtpBtn: 'TABBATAR KA SHIGA',
  changePhoneNumber: 'Sauya nambar waya',
  resendOtpBtn: 'Sake Tura Lambar',
  errMissingPhone: 'Ka shigar da nambar waya mai inganci.',
  errMissingOtp: 'Ka shigar da lambar tabbatarwa mai lambobi 6.',
  otpSentInfoPrefix: 'An tura lambar tabbatarwa ta SMS zuwa',
  navHome: 'Sabuntawa',
  navUpdates: 'Sabuntawa',
  navAcademy: 'Makaranta',
  navCommunities: 'Abokai',
  navSearch: 'Nema',
  navChat: 'Tattaunawa',
  navNotifications: 'Sanarwa',
  navProfile: 'Asusu',
  newPost: 'Sabon Post',
  createPost: 'Sabon Post',
  signOut: 'Fita',
  filterAll: 'Duka',
  filterPrivate: 'Sirri',
  filterGroups: 'Groups',
  filterChannels: 'Channels',
  newPrivateAction: '+ Sabon Sirri',
  newGroupAction: '+ Sabon Group',
  newChannelAction: '+ Sabon Channel',
  searchUnifiedPlaceholder: 'Nemi hira, group, channel, ko USY FX AI...',
  askDeepThinkAction: 'Tambayi USY FX',
  privateChatLabel: 'Maganar Sirri',
  newPrivateChat: 'Sabuwar Maganar Sirri',
  startPrivateChatHint: 'Zaɓi mutum ɗaya don maganar sirri tsakaninku ku biyu',
  createGroup: 'Ƙirƙiri Group',
  createGroupSub: 'Tattaunawa da abokai da yawa',
  groupNameLabel: 'Sunan Group',
  groupDescLabel: 'Bayani (Na zaɓi)',
  selectMembersLabel: 'Zaɓi Membobi',
  membersWord: 'membobi',
  emptyGroupsTitle: 'Babu Group tukuna',
  emptyGroupsDesc: 'Ƙirƙiri sabon group don tattaunawa da abokai da yawa a lokaci guda.',
  manageMembersBtn: 'Membobi',
  createChannel: 'Ƙirƙiri Channel',
  createChannelSub: 'Yaɗa sanarwa ga mabiyanka',
  channelNameLabel: 'Sunan Channel',
  channelDescLabel: 'Bayani kan Channel',
  channelReadOnlyHint: 'Mai wannan channel ne kaɗai ke iya tura saƙo a nan.',
  broadcastPlaceholder: 'Rubuta sanarwa zuwa channel...',
  emptyChannelsDesc: 'Ƙirƙiri channel don yaɗa sanarwa ga mabiyanka, ko ka bi channels na jama’a.',
  channelsTitle: 'Channels',
  communityFeedTitle: 'Sabbin Rubuce-rubuce',
  toastGroupCreated: 'An ƙirƙiri sabon group!',
  toastChannelCreated: 'An ƙirƙiri sabon channel!',
  whatsOnMind: 'Me kake son wallafawa?',
  postAction: 'Wallafa',
  emptyFeedTitle: 'Barka da zuwa USY FX!',
  emptyFeedDesc:
    'Babu wani post a cikin feed tukuna. Wallafa rubutunka na farko domin fara tattaunawa.',
  createFirstPost: 'Wallafa Post na Farko',
  share: 'Raba',
  deepThink: 'USY FX',
  hideInsight: 'Ɓoye Nazari',
  deepThinkInsightHeader: 'USY FX · Nazari',
  analyzingPost: 'Ana nazari kan wannan rubutu...',
  commentsTitle: 'Tsokaci',
  noComments: 'Babu comment tukuna. Ka zama na farko da zai yi tsokaci.',
  commentAsPrefix: 'Rubuta comment a matsayin',
  send: 'Tura',
  newPostTitle: 'Sabon Post',
  postingAs: 'Ana wallafawa a matsayin',
  postPlaceholder: 'Me kake son wallafawa?',
  showDraftHelper: 'Yi amfani da USY FX don tsara rubutu',
  hideDraftHelper: 'Ɓoye mataimakin USY FX',
  draftPromptPlaceholder: 'Fadi ra’ayinka (misali: Nasiha kan haɗin kai)...',
  draftPostBtn: 'Tsara Rubutu',
  thinkingBtn: 'Ana tunani...',
  cancel: 'Soke',
  publish: 'Wallafa',
  searchPeoplePlaceholder: 'Nemi mutane...',
  noSearchResultsPrefix: 'Ba a sami kowa mai suna',
  noSearchResultsHint: 'Gwada neman wani suna ko handle na aboki.',
  followersWord: 'mabiya',
  followBtn: 'Bi',
  followingBtn: 'Kana Bi',
  conversationsTitle: 'Tattaunawa',
  tapToChat: 'Taɓa domin chat',
  deepThinkTitle: 'USY FX AI',
  deepThinkTagline: 'Mataimakin Koyo · Tambayoyi',
  deepThinkHeaderSub: 'Mataimakin Koyo · Hausa da Turanci',
  deepThinkWelcome:
    'Barka da zuwa USY FX. Ka tambaye ni duk wata tambaya kan ilimin kasuwanci (trading), karatu, fasaha, lissafi, ko nazari—a Hausa ko Turanci.',
  emptyChatTitlePrefix: 'Fara tattaunawa da',
  emptyChatHint: 'Rubuta saƙo a ƙasa domin tura gaisuwa ko magana.',
  deepThinkTyping: 'USY FX yana tunani...',
  askDeepThinkPlaceholder: 'Tambayi USY FX (Hausa ko Turanci)...',
  writeMessagePlaceholder: 'Rubuta saƙo...',
  fullChat: 'Buɗe Chat',
  deepThinkPanelDesc:
    'Mataimakin USY FX don koyon trading, amsa tambayoyi, da nazari a Hausa ko Turanci.',
  askHighThinkingBtn: 'Tambayi USY FX',
  thinkingShort: 'Ana tunani...',
  answerHeader: 'Amsa (USY FX)',
  peopleOnAlAmana: 'Mutane a USY FX',
  notificationsTitle: 'Sanarwa',
  unreadUpdatesWord: 'sabbin sanarwa',
  allCaughtUp: 'An karanta duka',
  markAllRead: 'Karanta duka',
  noNotifications: 'Babu sanarwa tukuna.',
  notifNew: 'Sabo',
  notifLiked: 'ya ji daɗin rubutunka',
  notifFollowed: 'ya fara bin ka',
  notifCommented: 'ya yi tsokaci a rubutunka',
  postsStat: 'Rubutu',
  followersStat: 'Mabiya',
  followingStat: 'Waɗanda kake bi',
  editProfile: 'Gyara Profile',
  editProfileSub: 'Gyara hoto, suna da bayani',
  profilePhotoLabel: 'Hoton Profile',
  uploadPhotoBtn: 'Saka Hoto',
  removePhotoBtn: 'Cire',
  onlineLabel: 'Yana kan layi',
  msgSendingLabel: 'Ana turawa...',
  msgSentLabel: 'An tura',
  msgReadLabel: 'An karanta',
  msgFailedLabel: 'Bai tafi ba',
  msgRetryBtn: 'Sake turawa',
  msgCancelSendBtn: 'Soke',
  settingsTitle: 'Saituna',
  aboutApp: 'Game da Manhaja',
  signOutSub: 'Fita daga asusu',
  yourPosts: 'Rubuce-rubucenka',
  noUserPosts: 'Ba ka wallafa wani post tukuna ba.',
  displayNameLabel: 'Suna',
  bioLabel: 'Bayani (Bio)',
  save: 'Ajiye',
  saving: 'Ana ajiyewa...',
  appearanceTitle: 'Siffar Allo',
  appearanceDesc: 'Zaɓi tsakanin haske (Light) ko duhu (Dark)',
  lightLabel: 'Haske',
  darkLabel: 'Duhu',
  languageTitle: 'Zaɓin Yare',
  languageDesc: 'Sauya yaren manhaja tsakanin Hausa da Turanci',
  hausaName: 'Hausa',
  englishName: 'Turanci',
  aboutTitle: 'Game da USY FX',
  aboutBody:
    'USY FX dandali ne na koyon kasuwanci (trading education), tattaunawar al’umma, groups, da koyon AI a Hausa da Turanci. (USY FX Community & Education Platform — operated under World Connection)',
  toastPostPublished: 'An wallafa sabon post!',
  toastCopiedPrefix: 'An kwafi rubutun',
  toastProfileSaved: 'An sabunta profile!',
  toastLanguageChanged: 'An sauya yare zuwa Hausa',
  connectingApp: 'Ana haɗa USY FX...',
  voiceMessageLabel: 'Saƙon Murya',
  recordingVoice: 'Ana rikodin murya...',
  cancelRecording: 'Soke',
  sendVoiceNote: 'Tura Saƙon Murya',
  voiceMicLabel: 'Rikodin murya',
  voiceTooLargeErr: 'Saƙon murya ya yi tsawo sosai (iya daƙiƙa 60).',
  micPermissionErr: 'Ba a sami izinin makirufo (Microphone) ba.',
  camPermissionErr: 'Ba a sami izinin kamara ko makirufo ba.',
  audioCallBtn: 'Kiran Murya',
  videoCallBtn: 'Kiran Bidiyo',
  incomingAudioCall: 'Kiran Murya Mai Zuwa',
  incomingVideoCall: 'Kiran Bidiyo Mai Zuwa',
  callingStatus: 'Ana kira...',
  connectingCallStatus: 'Ana haɗawa...',
  connectedCallStatus: 'An haɗu',
  callEndedStatus: 'An yanke kiran',
  callDeclinedStatus: 'An ƙi amsa kiran',
  answerCallBtn: 'Amsa',
  declineCallBtn: 'Ƙi',
  endCallBtn: 'Yanke',
  muteMicBtn: 'Rufe Murya',
  unmuteMicBtn: 'Buɗe Murya',
  cameraOffBtn: 'Rufe Kamara',
  cameraOnBtn: 'Buɗe Kamara',
  flipCameraBtn: 'Juya Kamara',
  sponsoredLabel: 'Talla · Sponsored',
  manageSponsoredBtn: 'Tallan ’Yan Kasuwa',
  sponsoredModalTitle: 'Gudanar da Tallan ’Yan Kasuwa',
  sponsoredModalSub:
    'Wallafa tallan kasuwanci ko shafin da zai bayyana a saman Sabuntawa',
  businessNameLabel: 'Sunan Kasuwa / Kamfani',
  adHeadlineLabel: 'Taken Talla',
  adBodyLabel: 'Cikakken Bayanin Talla',
  ctaLabelField: 'Sunan Maɓalli (misali: Tuntuɓi a WhatsApp)',
  actionUrlLabel: 'Link na Tuntuɓa (https://wa.me/... ko Shafi)',
  publishAdBtn: 'Wallafa Talla',
  adStatusActive: 'Yana Aiki',
  adStatusPaused: 'An Dakatar',
  pauseAdBtn: 'Dakatar',
  resumeAdBtn: 'Kunna',
  deleteAdBtn: 'Goge',
  noSponsoredAds: 'Babu talla tukuna. Ƙirƙiri tallanka na farko a sama.',
  toastAdPublished: 'An wallafa sabon talla!',
  errInvalidUrl: 'Link dole ya fara da https:// ko http://',
  adMediaLabel: 'Bidiyo ko Hoton Talla (Na Zaɓi)',
  adPhotoBtn: 'Hoton Talla',
  adVideoBtn: 'Bidiyon Talla (har minti 20)',
  vipBadge: 'VIP',
  vipChannelToggleLabel: 'VIP Channel (Na Kuɗi)',
  vipChannelToggleHint:
    'Membobin da ka buɗe wa hanya ne kaɗai za su karanta saƙonni',
  vipPriceLabelField: 'Farashi (misali: ₦2,000 / wata)',
  vipPaymentInfoField: 'Hanyar Biya (Paystack link ko Banki + WhatsApp)',
  vipPaymentInfoPlaceholder:
    'Misali: Biya ₦2,000 zuwa https://paystack.com/pay/... ko Asusu: 0123456789 (GTBank), sai ka tura shaida a WhatsApp',
  vipLockedTitle: 'VIP Channel — Membobin da suka biya kaɗai',
  vipLockedDesc:
    'Don ganin sanarwa da bayanai masu muhimmanci a wannan VIP channel, bi umarnin biyan kuɗi na ƙasa sannan mai channel ya buɗe maka.',
  vipHowToPayTitle: 'Yadda Ake Biya',
  vipOpenPaymentLink: 'Buɗe Hanyar Biya',
  vipCopyPaymentInfo: 'Kwafi Bayanan Biya',
  vipCopiedToast: 'An kwafi bayanan biya!',
  vipWaitingActivation:
    'Idan ka riga ka biya, tura wa mai channel shaidar biya domin ya buɗe maka.',
  vipMessageCreatorBtn: 'Tura Shaida ga Mai Channel',
  manageVipBtn: 'Membobin VIP',
  vipMembersTitle: 'Gudanar da VIP Channel',
  vipMembersSub: 'Buɗe wa waɗanda suka biya kuɗi ko gyara farashi',
  grantVipBtn: 'Buɗe VIP',
  revokeVipBtn: 'Cire VIP',
  vipActiveBadge: 'VIP A Buɗe',
  vipBroadcastHint:
    'VIP Channel · Saƙonni na buɗewa ga membobin VIP ne kaɗai.',
  vipSettingsSaved: 'An sabunta saitunan VIP!',
  vipMemberLimitNote:
    'Ana iya ƙara har zuwa membobin VIP 49 a kowane VIP channel.',
  vipDaysWord: 'kwanaki',
  vipAutoLockBanner: 'VIP na Wata 1 · Zai rufe da kansa bayan',
  vipExpiredTitle: 'Wa’adin VIP na wata 1 ya ƙare',
  vipExpiredDesc:
    'Wannan VIP channel ya rufe da kansa bayan kwanaki 30. Biya kuɗin sabuntawa sannan ka tura sabon rasit don sake buɗewa.',
  vipExpiredBadge: 'Ya ƙare',
  vipRenewBtn: 'Sabunta (+Wata 1)',
  vipSubmitReceiptTitle: 'Tura Rasit na Biya don Tantancewa',
  vipAmountPaidLabel: 'Adadin da aka biya',
  vipReferenceLabel: 'Lambar Shaida / Sunan Asusu',
  vipNoteLabel: 'Ƙarin Bayani (Na zaɓi)',
  vipReceiptImageLabel: 'Hoton Rasit (Screenshot)',
  vipPickReceiptBtn: 'Zaɓi Hoton Rasit',
  vipChangeReceiptBtn: 'Sauya Hoto',
  vipSubmitReceiptBtn: 'Tantance & Tura Rasit',
  vipVerifyingReceiptBtn: 'Ana tantance rasit...',
  vipReceiptSentToast:
    'An tura rasit! Mai channel zai duba alert ya buɗe maka wata 1.',
  vipReceiptsTab: 'Rasitai',
  vipMembersTab: 'Membobi & Farashi',
  vipPendingStatus: 'Yana Jiran Amincewa',
  vipApprovedStatus: 'An Amince · An Buɗe Wata 1',
  vipRejectedStatus: 'An Ƙi Rasit',
  vipVerdictMatch: 'Rasit Ya Dace',
  vipVerdictReview: 'A Duba Alert Sosai',
  vipVerdictMismatch: 'Rasit Bai Dace Ba',
  vipVerdictUnavailable: 'Ba a bincika ba',
  vipApproveAndGrantBtn: 'Amince & Buɗe (Wata 1)',
  vipRejectReceiptBtn: 'Ƙi Rasit',
  vipNoReceiptsYet: 'Babu rasit ɗin biya da aka tura tukuna.',
  vipSafetyTip:
    'App yana tantance hoton rasit da adadin kuɗi da kansa, amma ka tabbatar da alert a bankinka kafin ka danna Amince don kare kai daga rasit na bogi.',
  vipErrNeedAmountOrImage:
    'Rubuta adadin da aka biya ko ka saka hoton rasit.',
  vipBillingTypeLabel: 'Tsarin Biyan VIP',
  vipBillingMonthlyLabel: 'Na Wata-Wata (Kwanaki 30)',
  vipBillingMonthlyHint: 'Zai rufe da kansa bayan wata 1 har sai an sabunta',
  vipBillingOnceLabel: 'Biya Sau Ɗaya (Na Dindindin)',
  vipBillingOnceHint: 'Idan mutum ya biya sau ɗaya, zai ci gaba da kasancewa a buɗe har abada',
  vipOnceBadge: 'Na Dindindin',
  vipLifetimeBanner: 'VIP Na Dindindin · Biya Sau Ɗaya',
  vipLockedOnceDesc:
    'Wannan VIP channel na biya sau ɗaya ne (na dindindin). Biya kuɗin sannan ka tura rasit domin a buɗe maka har abada.',
  vipApproveLifetimeBtn: 'Amince & Buɗe (Na Dindindin)',
  vipApprovedLifetimeStatus: 'An Amince · VIP Na Dindindin',
  vipReceiptSentOnceToast:
    'An tura rasit! Mai channel zai duba alert ya buɗe maka VIP na dindindin.',
  channelTierLabel: 'Nau’in Channel',
  channelTierFreeLabel: 'Kyauta (Free)',
  channelTierPaidLabel: 'Na Kuɗi (VIP / Course)',
  vipBillingWeeklyLabel: 'Mako-Mako (Kwanaki 7)',
  vipBillingWeeklyHint: 'Zai rufe bayan kwana 7 har sai an sabunta',
  vipWeeklyBadge: 'Mako-Mako',
  vipMonthlyShort: 'Wata-Wata',
  vipOnceShort: 'Sau Ɗaya',
  priceNgnLabel: 'Farashi a Naira (NGN, mafi ƙaranci ₦100)',
  errMinPriceNgn: 'Mafi ƙarancin farashin channel shi ne ₦100.',
  creatorBankSectionTitle: 'Bayanan Asusun Banki (Payout Details)',
  bankNameLabel: 'Sunan Banki',
  accountNumberLabel: 'Lambar Asusu (Account Number)',
  accountNameLabel: 'Sunan Asusu (Account Name)',
  errBankDetailsRequired:
    'Shigar da sunan banki, lambar asusu (a ƙalla lambobi 6), da sunan asusu.',
  payAndJoinBtn: 'Biya ka Shiga',
  renewAndJoinBtn: 'Sabunta ka Shiga',
  processingPaystackBtn: 'Ana buɗe Paystack...',
  verifyingPaystackBtn: 'Ana tabbatar da biyan kuɗi...',
  paystackSuccessToast: 'An tabbatar da biyan kuɗi! An buɗe maka channel.',
  paystackEmailLabel: 'Imel don Rasit na Paystack',
  paystackEmailPlaceholder: 'misali@gmail.com',
  paystackMissingKeyErr:
    'Ba a saita maɓallin Paystack (VITE_PAYSTACK_PUBLIC_KEY) tukuna ba. Sanya shi a Vercel ko Environment Variables.',
  paystackSecuredNote:
    'Biya cikin aminci ta Paystack (ATM Card, Bank Transfer, USSD)',
  manualTransferToggle: 'Ko tura rasit ɗin transfer da hannu',
  creatorEarningsTitle: 'Kuɗaɗen Shiga (Creator Earnings)',
  creatorEarningsSub: '90% naka ne · 10% kuɗin dandalin USY FX',
  totalPaidMembersLabel: 'Membobin da Suka Biya',
  creatorBalanceLabel: 'Kuɗinka (90%)',
  grossRevenueLabel: 'Jimillar Ciniki',
  platformFeeNoteLabel: 'Kuɗin Dandali (10%)',
  requestedPayoutTotalLabel: 'Waɗanda Aka Nema',
  requestPayoutBtn: 'Nemi Ciren Kuɗi (Request Payout)',
  requestingPayoutBtn: 'Ana aika buƙata...',
  payoutRequestedToast: 'An aika buƙatar ciren kuɗi zuwa asusunka!',
  errNoPayoutBalance:
    'Dole ne ka samu a ƙalla ₦100 a asusun kuɗinka kafin neman cirewa.',
  saveBankDetailsBtn: 'Ajiye Bayanan Banki',
  bankDetailsSavedToast: 'An sabunta bayanan banki!',
  recentPayoutsTitle: 'Tarihin Buƙatun Ciren Kuɗi',
  payoutStatusPending: 'Ana Duba',
  payoutStatusPaid: 'An Biya',
  payoutStatusProcessing: 'Ana Aiki',
  payoutStatusRejected: 'An Ƙi',
  vipAutoLockWeeklyBanner: 'VIP na Mako 1 · Zai rufe bayan',
  vipExpiredWeeklyDesc:
    'Wa’adin mako 1 (kwanaki 7) ya ƙare. Biya kuɗin sabuntawa a ƙasa don sake buɗe channel.',
  selectBankLabel: 'Zaɓi Banki (Nigeria)',
  verifyAccountBtn: 'Tabbatar da Asusu',
  verifyingAccountBtn: 'Ana dubawa...',
  accountVerifiedLabel: 'An tabbatar da asusu',
  autoSplitActiveBadge: 'Raba 90% Kai Tsaye Yana Aiki (Paystack Subaccount)',
  autoSplitPendingBadge: 'Zaɓi banki kuma ajiye don Paystack ya riƙa tura 90% kai tsaye',
  autoSettledBalanceLabel: 'An Tura Banki Kai Tsaye (90%)',
  adminPayoutsTitle: 'Biyan Kuɗin Malaman Channel (Admin)',
  adminPayoutsSub: 'Tura kuɗi ta Paystack ko alama an biya ga malaman da suka nema',
  adminPayNowBtn: 'Biya ta Paystack',
  adminMarkPaidBtn: 'Alama An Biya',
  adminRejectPayoutBtn: 'Ƙi Buƙata',
  adminNoPendingPayouts: 'Babu buƙatar ciren kuɗi da ke jiran biya.',
  payoutProcessingToast: 'An tura buƙatar biyan kuɗi zuwa bankinka ta Paystack!',
  payoutInstantFailedFallbackToast:
    'An ajiye buƙatar ciren kuɗinka. Admin zai kammala turawa zuwa bankinka.',
  paystackKeysMissingBanner:
    'Ba a saita maɓallan Paystack (PAYSTACK_SECRET_KEY da VITE_PAYSTACK_PUBLIC_KEY) a Secrets tukuna ba. Tabbatar da asusu da raba kashi 90% kai tsaye za su fara aiki da zarar an sanya su.',
  paystackKeysMissingSaveNote:
    'An ajiye bayanan bankinka a nan, amma ba a ƙirƙiri Paystack Subaccount ba saboda ba a saita maɓallin PAYSTACK_SECRET_KEY tukuna ba.',
  translateBtn: 'Fassara',
  translatingLabel: 'Ana fassara...',
  translatedToPrefix: 'Fassara zuwa',
  hideTranslationBtn: 'Ɓoye',
  transcribeBtn: 'Rubuta Murya',
  transcribingLabel: 'Ana rubutawa...',
  transcriptLabel: 'Rubutun Murya',
  hideTranscriptBtn: 'Ɓoye',
  summarizeChatBtn: 'Taƙaita Hira',
  summarizeShortBtn: 'Taƙaita',
  summarizingLabel: 'Ana taƙaitawa...',
  chatSummaryTitle: 'Taƙaitaccen Hirar Kwanan Nan',
  summaryMessagesWord: 'saƙonni',
  summaryEmptyErr: 'Babu saƙonnin da za a taƙaita tukuna.',
  inviteLinkTitle: 'Link ɗin Gayyata',
  groupInviteReadyTitle: 'An Ƙirƙiri Group · Link ɗin Gayyata',
  channelInviteReadyTitle: 'An Ƙirƙiri Channel · Link ɗin Gayyata',
  inviteLinkDesc:
    'Tura wannan link ɗin ga abokai ko jama’a domin su shiga kai tsaye:',
  copyInviteLinkBtn: 'Kwafi Link',
  shareInviteLinkBtn: 'Tura Link',
  linkCopiedToast: 'An kwafi link ɗin!',
  openRoomBtn: 'Buɗe Yanzu',
  joiningViaLinkToast: 'Ana shiga ta link...',
  joinedGroupToast: 'An shigar da kai group ɗin!',
  joinedChannelToast: 'An buɗe channel ɗin!',
  inviteNotFoundErr: 'Ba a sami wannan group ko channel ba.',
  groupFullErr: 'Wannan group ya cika (iyaka mutane 50).',
  shorteningLinkLabel: 'Ana gajarta link...',
  installAppTitle: 'Sauke USY FX',
  installAppSubtitle: 'Saka a wayarka don buɗewa kamar manhajar waya kai tsaye',
  installAppIosHint: 'Danna Share → Add to Home Screen a Safari (iPhone/iPad)',
  installAppBtn: 'Sauke App',
  dismissInstallLabel: 'Rufe shawarar sauke app',
  installIosModalTitle: 'Saka a Allon Waya (iPhone)',
  installIosStep1Title: 'Danna maɓallin Share a Safari',
  installIosStep1Desc: 'Yana ƙasa ko saman allon Safari (alama mai kibiya zuwa sama).',
  installIosStep2Title: 'Zaɓi "Add to Home Screen"',
  installIosStep2Desc: 'Gungura ƙasa ka danna "Add to Home Screen", sai ka danna "Add".',
  installIosGotItBtn: 'Na Gane',
  installAppProfileSub: 'Saka a wayarka don buɗewa ba tare da browser ba',
  enableNotificationsTitle: 'Kunna Sanarwar Saƙonni',
  enableNotificationsDesc: 'Samu ƙara da sanarwa kai tsaye idan an turo maka sabon saƙo',
  enableNotificationsBtn: 'Kunna Sanarwa',
  dismissNotifLabel: 'Rufe shawarar kunna sanarwa',
  notifRowLabel: 'Sanarwar Wayar (Push Alerts)',
  notifRowOnSub: 'A kunne · Ana nuna sanarwar saƙonni',
  notifRowOffSub: 'A rufe · Danna don kunnawa',
  notifRowBlockedSub: 'An toshe a browser · Buɗe a Site Settings',
  notifSoundLabel: 'Sautin Sanarwa',
  notifSoundOnSub: 'Ƙara tana kunne ga sabbin saƙonni',
  notifSoundOffSub: 'Shiru (babu ƙara)',
  notifEnabledToast: 'An kunna sanarwar saƙonni!',
  notifDisabledToast: 'An kashe sanarwar wayar.',
  notifBlockedToast: 'Browser ta toshe izinin sanarwa — buɗe a Settings.',
  notifWelcomeBody: 'An kunna sanarwar USY FX! Za ka riƙa samun sanarwa da ƙara ga sabbin saƙonni.',
  notifNewMessageFromPrefix: 'Sabon saƙo daga',
  notifNewChannelPostPrefix: 'Sabon sako a channel:',
  photoBtn: 'Hoto',
  shortVideoBtn: 'Gajeran Bidiyo',
  shortVideosFilter: 'Gajerun Bidiyo',
  photosFilter: 'Hotuna',
  allPostsFilter: 'Duka',
  shortVideoDurationHint: 'Bidiyo har zuwa minti 20 (≤ 100MB)',
  videoTooLongErr: 'Bidiyon ya wuce minti 20. Zaɓi bidiyo mai tsawon ≤ minti 20.',
  videoTooLargeErr:
    'Girman fayil ɗin ya yi yawa (max 100MB). Rage girman bidiyon ka sake gwadawa.',
  invalidMediaErr: 'Ba a gane wannan hoto ko bidiyon ba. Zaɓi JPG/PNG/WebP ko MP4/WebM.',
  compressingVideoLabel: 'Ana rage girman bidiyo...',
  uploadingMediaLabel: 'Ana ɗaurawa...',
  tapToPlayVideo: 'Danna don kunna bidiyo',
  loadingVideoLabel: 'Ana buɗe bidiyo...',
  removeMediaBtn: 'Cire',
  deletePostBtn: 'Goge',
  confirmDeletePostBtn: 'Tabbatar Goge',
  toastPostDeleted: 'An goge rubutun!',
  emptyFilteredMediaTitle: 'Babu abin da aka ɗaura a nan tukuna',
  emptyFilteredMediaDesc: 'Fara ɗaura hoto ko gajeran bidiyo domin al’umma su gani.',
  attachMediaBtn: 'Hoto / Bidiyo',
  chatPhotoLabel: '📷 Hoto',
  chatVideoLabel: '🎥 Bidiyo',
  chatVideoBtn: 'Bidiyo (har minti 3)',
  channelVideoBtn: 'Bidiyo (har minti 20)',
  channelVideoLimitHint: 'Masu channel: bidiyo har minti 20 da hotuna (kyauta har 200MB)',
  chatVideoTooLongErr: 'Bidiyon ya wuce minti 3. Zaɓi bidiyo ≤ minti 3.',
  channelVideoTooLongErr: 'Bidiyon channel ya wuce minti 20. Zaɓi bidiyo ≤ minti 20.',
  chatVideoTooLargeErr: 'Girman bidiyon ya wuce iyaka (max 200MB). Rage girmansa ka sake gwadawa.',
  storageLargeVideoBlockedErr:
    'Girman bidiyon ya wuce 200MB. Rage girmansa ƙasa da 200MB ka sake gwadawa.',
  communityPostsSubTab: 'Rubutun Al’umma',
  youtubeVideosSubTab: 'Bidiyon YouTube',
  ytTabTitle: 'Kalli Bidiyon YouTube',
  ytTabSubtitle: 'Nemo ko kalli bidiyoyi kai-tsaye a cikin USY FX',
  ytSearchPlaceholder: 'Nemi bidiyo, liƙa link na YouTube, ko Channel ID (UC...)',
  ytSearchBtn: 'Nema',
  ytRefreshBtn: 'Sabunta',
  ytAllChannelsChip: 'Duk Tashoshi',
  ytNowPlayingLabel: 'Ana Nunawa Yanzu',
  ytDirectVideoTitle: 'Bidiyon YouTube Kai-tsaye',
  ytLoadingLabel: 'Ana kawo bidiyoyi...',
  ytNoVideosTitle: 'Ba a sami bidiyo ba',
  ytNoVideosDesc: 'Gwada wata kalmar nema, ko zaɓi ɗaya daga cikin tashoshin sama, ko liƙa link na YouTube.',
  ytLoadErrorFallback: 'Ba a iya kawo bidiyon YouTube a yanzu ba. Sake gwadawa.',
  ytApiNotEnabledNotice:
    'Ba a kunna YouTube Data API v3 a maɓallinka tukuna ba — ana amfani da tashoshin RSS kyauta ba tare da iyaka ba.',
  ytApiQuotaNotice:
    'Iyakar neman YouTube API ta cika na dan lokaci — ana amfani da tashoshin RSS kyauta.',
  ytRssModeNotice:
    'Ana nuna sabbin bidiyoyi daga tashoshin RSS kyauta. Hakanan za ka iya liƙa kowane link na YouTube ko Channel ID (UC...).',
  reelsModeBtn: 'Yanayin Reels',
  reelsAutoNextOn: 'Canza Kai Tsaye: A Kunne',
  reelsAutoNextOff: 'Canza Kai Tsaye: A Kashe',
  reelsSwipeHint: 'Ja sama ko ƙasa don shiga wani bidiyo',
  reelsPrevBtn: 'Bidiyon Baya',
  reelsNextBtn: 'Bidiyo Na Gaba',
  reelsEndReached: 'An gama duka bidiyoyin',
  reelsWatchAgain: 'Sake Duba Daga Farko',
  reelsMuteBtn: 'Kashe Ƙara',
  reelsUnmuteBtn: 'Kunna Ƙara',
  buyDataNavBtn: 'Data & Kati',
  buyDataTitle: 'Sayi Data da Kati (VTU)',
  buyDataSubtitle: 'MTN, Airtel, Glo da 9mobile cikin sauri ta USY FX',
  buyDataTabBuy: 'Sayi Data / Kati',
  buyDataTabHistory: 'Tarihin Ciniki',
  walletBalanceLabel: 'Kuɗin Wallet ɗinka',
  fundWalletBtn: 'Saka Kuɗi',
  fundWalletTitle: 'Saka Kuɗi a Wallet (Paystack)',
  fundWalletAmountLabel: 'Adadin Kuɗi (₦)',
  fundWalletConfirmBtn: 'Biya ta Paystack',
  fundWalletExactHint: 'Idan za ka tura kuɗi (Transfer) ta banki/OPay, tura daidai adadin da ke rubuce a kan allon Paystack.',
  fundingWalletLabel: 'Ana tabbatarwa...',
  walletFundedSuccess: 'An ƙara kuɗi cikin wallet ɗinka lafiya!',
  selectNetworkLabel: 'Zaɓi Layi (Network)',
  selectPlanLabel: 'Zaɓi Tsarin Data',
  dataPhoneLabel: 'Lambar Waya (Lambobi 11)',
  phoneNumberPlaceholder: 'Misali: 08012345678',
  phoneInvalidErr: 'Shigar da ingantacciyar lambar wayar Najeriya mai lambobi 11 (kamar 08012345678).',
  buyDataSubmitBtn: 'Sayi Data (Cire a Wallet)',
  buyingDataLabel: 'Ana cire kuɗi & tura data...',
  buyWithPaystackBtn: 'Biya Kai-Tsaye ta Paystack',
  adminDirectSmePlugToggle: 'Yi amfani da asusun USY FX kai-tsaye (Admin - ba zai taɓa wallet ba)',
  insufficientWalletHint: 'Kuɗin wallet ɗinka bai isa wannan saye ba. Dole ne ka danna "Saka Kuɗi" a sama ka zuba kuɗi a wallet kafin ka sayi data ko kati.',
  paystackMinAmountHint: 'Biyan Paystack kai-tsaye yana farawa daga ₦100. Saka ₦100+ a wallet don sayen ƙananan adadi.',
  refreshPlansBtn: 'Sabunta Tsare-tsare',
  plansLoadingLabel: 'Ana loda tsare-tsaren data...',
  noPlansForNetwork: 'Babu tsare-tsaren data a kan wannan layin a yanzu.',
  smePlugNotConfiguredNotice: 'Ba a sa makullin API na sayen data/kati na gaske a Secrets ba tukuna (BILALSADASUB_API_KEY, VTPASS_API_KEY + VTPASS_SECRET_KEY, ko SMEPLUG_API_KEY). Babu tsare-tsaren bogi da za a nuna.',
  receiptTitle: 'An Tura Data Cikin Nasara!',
  receiptRefLabel: 'Lambar Shaida (Ref)',
  receiptProviderRefLabel: 'Lambar USY FX',
  receiptNetworkLabel: 'Layi',
  receiptPlanLabel: 'Tsari / Kati',
  receiptPhoneLabel: 'Lambar Waya',
  receiptAmountLabel: 'Kuɗi',
  receiptStatusLabel: 'Hali',
  buyAnotherDataBtn: 'Sake Sayen Data',
  txHistoryEmptyTitle: 'Babu tarihin saye tukuna',
  txHistoryEmptyDesc: 'Duk kuɗin da ka saka a wallet da data ko katin da ka saya za su bayyana a nan.',
  txTypeTopup: 'Saka Kuɗi a Wallet',
  txTypePurchase: 'Sayen Data / Kati',
  serviceTypeData: 'Sayi Data',
  serviceTypeAirtime: 'Sayi Kati (Airtime)',
  airtimeAmountLabel: 'Adadin Kati (₦50 - ₦50,000)',
  airtimeAmountHint: 'Za a cire kuɗin nan take daga wallet ɗinka kamar banki da zarar ka saya.',
  buyAirtimeSubmitBtn: 'Sayi Kati (Cire a Wallet)',
  buyingAirtimeLabel: 'Ana cire kuɗi & tura kati...',
  receiptAirtimeTitle: 'An Tura Kati Cikin Nasara!',
  buyAnotherAirtimeBtn: 'Sake Sayen Kati',
  walletRefundedNotice: 'Tura kuɗi bai yiwu ba — an mayar da kuɗinka cikin wallet ɗinka nan take.',
  servicesHubNavBtn: 'Kasuwa & Ayyuka',
  servicesHubTitle: 'Kasuwa & Ayyukan Kuɗi',
  servicesHubSubtitle: 'Biya Wuta, AI na Kuɗi, Kasuwar Escrow, Alamar Tabbatarwa da Ajin Sana’a',
  serviceTabBills: 'Wuta & TV',
  serviceTabProAi: 'AI na Kuɗi',
  serviceTabEscrow: 'Kasuwar Escrow',
  serviceTabVerified: 'Blue Badge',
  serviceTabCourses: 'Ajin Koyon Sana’a',
  payFromWalletBtn: 'Biya Daga Wallet',
  payViaPaystackBtn: 'Biya Ta Paystack',
  billsElectricityTab: 'Wuta (NEPA)',
  billsTvTab: 'Cable TV',
  billsExamTab: 'Exam PIN',
  billsProviderLabel: 'Zaɓi Kamfani / Hukuma',
  billsPackageLabel: 'Zaɓi Tsari (Package)',
  billsAccountRefLabel: 'Lambar Mita / IUC / Wayar Shaida',
  billsMeterPlaceholder: 'Shigar da lambar mita ko smartcard...',
  billsVerifyBtn: 'Duba Suna',
  billsVerifyingBtn: 'Ana dubawa...',
  billsAutoVerifyingHint: 'Ana tantance lambar kai tsaye...',
  billsLiveVerifiedBadge: 'An Gano Sunan Mai Asusu (Live)',
  billsServiceFeeLabel: 'Kuɗin Hidima',
  billsTotalLabel: 'Jimillar Biya',
  billsQueueNotice: 'Ba a sa tsarin biyan kai-tsaye na USY FX ba tukuna — duk odar da aka biya tana shiga Admin domin kawo maka Token/PIN kai tsaye ko mayar da kuɗi cikin wallet.',
  billsMyOrdersTitle: 'Ododin Wuta, TV da Exam ɗinka',
  billsAdminQueueTitle: 'Oda Masu Jiran Token/PIN (Admin)',
  billsTokenLabel: 'Token / PIN',
  billsDeliverBtn: 'Tura Token',
  billsRefundBtn: 'Mayar Wallet',
  billsOrderSubmittedToast: 'An karɓi odarka cikin nasara!',
  proAiTitle: 'Mai Taimakon AI na Kuɗi (Pro)',
  proAiSub: 'Rubuta CV, Tallan Kasuwa, Fassarar Kasuwanci da Malamin WAEC/JAMB',
  proAiPassActiveBanner: 'Pass ɗinka na wata 1 yana aiki — yi amfani kyauta!',
  proAiBuyPassBtn: 'Sayi Pass na Wata 1 (₦1,500)',
  proAiTaskCv: 'Rubuta CV & Wasika (₦200)',
  proAiTaskAd: 'Rubuta Tallan Kasuwa (₦150)',
  proAiTaskTranslate: 'Fassarar Pro EN↔HA (₦100)',
  proAiTaskTutor: 'Malamin WAEC / JAMB (₦150)',
  proAiPromptPlaceholder: 'Rubuta bayananka, kayan tallanka, ko tambayar darasi a nan...',
  proAiRunTaskBtn: 'Fara Aikin AI',
  proAiRunningLabel: 'Pro AI yana tsarawa...',
  proAiOutputLabel: 'Sakamakon Pro AI',
  verifiedBadgeTitle: 'Alamar Tabbatarwa (Verified Blue Badge)',
  verifiedBadgeSub: 'Sanya alamar gaskiya ta shudi a profile, rubutu, channels da kasuwa',
  verifiedActiveLabel: 'Shafinka Yana da Alamar Tabbatarwa!',
  verifiedMonthlyPlan: 'Wata-Wata · ₦1,000 / Kwanaki 30',
  verifiedAnnualPlan: 'Shekara-Shekara · ₦10,000 / Kwanaki 365 (Ajiye ₦2,000)',
  verifiedGetBtn: 'Kunna Blue Badge Yanzu',
  verifiedMemberTag: 'Tabbatacce',
  escrowTitle: 'Kasuwa Mai Aminci (Escrow)',
  escrowSub: 'USY FX tana riƙe kuɗin mai saye har sai kaya sun isa hannunsa lafiya',
  escrowBrowseTab: 'Sayi Kaya',
  escrowSellTab: 'Saka Talla',
  escrowOrdersTab: 'Cinikina (Escrow)',
  escrowBuyProtectedBtn: 'Sayi Cikin Aminci (Escrow)',
  escrowHeldLabel: 'Kuɗi Yana Cikin Escrow',
  escrowShippedLabel: 'An Aiko Kaya',
  escrowReleasedLabel: 'An Saki Kuɗi ga Mai Sayarwa',
  escrowDisputedLabel: 'Akwai Matsala / Dispute',
  escrowRefundedLabel: 'An Mayar da Kuɗi',
  escrowMarkShippedBtn: 'Alama An Aiko Kaya',
  escrowConfirmReleaseBtn: 'Na Karɓi Kaya — Saki Kuɗi',
  escrowDisputeBtn: 'Kawo Ƙara (Dispute)',
  escrowFeeNote: '95% ga mai sayarwa bayan karɓa · 5% kuɗin tsaron Escrow.',
  coursesTitle: 'Ajin Koyon Sana’a & Ilimi',
  coursesSub: 'Koyi sana’a ko koyar da darussa masu biyan kuɗi (90% ga malami)',
  coursesBrowseTab: 'Duba Darussa',
  coursesCreateTab: 'Buɗe Sabon Aji',
  coursesEnrollBtn: 'Shiga Aji & Buɗe Darussa',
  coursesEnrolledBadge: 'An Buɗe Maka Aji',
  coursesAddLessonBtn: 'Ƙara Darasi',
  coursesFeeNote: '90% na malami · 10% kuɗin dandalin USY FX.',
  coursesUploadVideoBtn: 'Saka Bidiyo (har awa 4 · 100 MB)',
  coursesUploadingVideo: 'Ana loda bidiyon darasi...',
  coursesVideoAttached: 'An haɗa bidiyon darasi a shirye',
  coursesYoutubeDetected: 'An gano bidiyon YouTube — zai kunnu a cikin manhaja',
  coursesRemoveVideoBtn: 'Cire Bidiyo',
  coursesVideoUrlPlaceholder: 'Liƙa link ɗin YouTube (Unlisted), Google Drive, ko Vimeo (https://...)',
  coursesOpenLessonsBtn: 'Buɗe Darussan Aji',
  coursesHideLessonsBtn: 'Rufe Darussa',
  coursesCreatorBadge: 'AjinKa (Malami)',
  coursesNoCoursesYet: 'Ba a wallafa aji tukuna ba',
  coursesPublishBtn: 'Wallafa Ajin Biyan Kuɗi',
  coursesTitleLabel: 'Sunan Aji',
  coursesPriceLabel: 'Kuɗin Shiga (NGN, mafi ƙanƙanta ₦100)',
  coursesCategoryLabel: 'Fanni / Category',
  coursesOverviewLabel: 'Takaitaccen Bayanin Aji',
  coursesLesson1Header: 'Darasi na 1 (Yana buɗewa bayan biyan kuɗi)',
  coursesCurriculumLabel: 'Jerin Darussa',
  coursesAddNewLessonHeader: 'Ƙara Sabon Darasi',
  coursesSaveLessonBtn: 'Ajiye Darasi',
  coursesOpenExternalVideo: 'Buɗe Link ɗin Bidiyo',
  coursesVideoUploadHint: 'Loda MP4/MOV/WebM har awa 4 (max 100 MB) ko link ɗin bidiyo.',
  coursesLessonsCountLabel: 'darussa',
  coursesEnrolledCountLabel: 'ɗalibai',
  coursesLongVideoTip:
    'Bidiyo sama da awa 1 (ko sama da 100 MB): ɗora shi a YouTube a matsayin "Unlisted" (ɓoyayye) ko Google Drive, sai ka liƙa link ɗin a ƙasa — zai kunnu a cikin darasin ga waɗanda suka biya kaɗai.',
  coursesDriveDetected: 'An gano bidiyon Google Drive — zai kunnu a cikin manhaja',
  coursesVimeoDetected: 'An gano bidiyon Vimeo — zai kunnu a cikin manhaja',
  coursesDriveBtn: 'Google Drive (Bidiyo Mai Tsawo)',
  coursesDriveConnectBtn: 'Haɗa da Google Drive',
  coursesDriveDisconnectBtn: 'Cire Haɗi',
  coursesDriveUploadNewBtn: 'Ɗora Sabon Bidiyo zuwa Drive',
  coursesDrivePickExistingBtn: 'Zaɓa daga Google Drive',
  coursesDriveSearchPlaceholder: 'Nemi sunan bidiyo a Drive...',
  coursesDriveEmpty: 'Ba a sami bidiyo a Google Drive ba.',
  coursesDrivePrivateWarn:
    'Wannan bidiyon yana a kulle a Google Drive. A cikin Google Drive, saita Share → Anyone with the link (Viewer) domin ɗalibai su iya kallo.',
  coursesDriveConfirmTitle: 'Tabbatar da Ɗora Bidiyo zuwa Google Drive',
  coursesDriveConfirmDesc:
    'Za a ɗora wannan bidiyon zuwa asusunka na Google Drive sannan a saita izinin kallon link domin ɗaliban da suka biya kuɗin darasin su kalle shi.',
  coursesDriveConfirmBtn: 'Eh, Ɗora zuwa Drive',
  coursesDriveUploadingLabel: 'Ana ɗora bidiyo zuwa Google Drive...',
  coursesDriveConnectedAs: 'An haɗa Drive:',
  adminDriveBadge: 'Admin Drive',
  adminDriveCourseHint:
    'A matsayinka na Admin, za ka iya haɗa Google Drive ɗinka don ƙirƙirar babban fayil (folder), ɗora bidiyo, da sanya shi a cikin kowane darasi ko VIP channel.',
  adminDriveAddLessonBtn: 'Admin: Ƙara Darasi / Drive',
  creatorSendEmailDriveBtn: 'Tura Bidiyo ta Email (Admin Drive)',
  creatorSendEmailDriveTitle: 'Tura Bidiyo Mai Tsawo zuwa Admin Google Drive',
  creatorSendEmailCourseDesc:
    'Don bidiyo mai girma (sama da 100 MB), tura wa Admin ta email (usmanwadaalamin@gmail.com) tare da bayanin darasin. Admin zai ɗora shi a Google Drive ya haɗa maka a cikin darasin.',
  creatorSendEmailChannelDesc:
    'Don dogon bidiyo a VIP Channel, tura wa Admin ta email (usmanwadaalamin@gmail.com) tare da sunan VIP Channel ɗinka. Admin zai ɗora shi a Google Drive ya turo maka link ko ya wallafa a VIP Channel ɗin.',
  creatorEmailActionBtn: 'Buɗe Email Don Turawa Admin',
  creatorCopyAdminEmailBtn: 'Kwafi Email na Admin',
  adminChannelDriveBtn: 'Admin: Ɗora Google Drive',
  adminChannelDriveInsertBtn: 'Sanya Link a Saƙo',
  adminChannelDrivePostBtn: 'Wallafa a Channel',
  adminDriveStudioBtn: 'Drive VIP',
  adminDriveStudioTitle: 'Admin Studio: Ɗora Bidiyo zuwa VIP Channel',
  adminDriveStudioSub:
    'Zaɓi kowane VIP Channel, ɗora bidiyo a Google Drive ɗinka, sannan ya hau channel ɗin kai tsaye.',
  adminStudioSelectChannelLabel: '1. Zaɓi Channel (Musamman VIP Channel)',
  adminStudioVipOnlyFilter: 'VIP Channels',
  adminStudioAllChannelsFilter: 'Duka Channels',
  adminStudioSearchChannels: 'Nemi sunan channel ko mai shi...',
  adminStudioNoChannels: 'Ba a sami channel da ya dace ba.',
  adminStudioCaptionLabel: '2. Taken Bidiyo / Saƙo (Na Zaɓi)',
  adminStudioCaptionPlaceholder: 'Misali: Darasi na 1 - Cikakken Bidiyo',
  adminStudioPickFileBtn: 'Zaɓi Bidiyo Daga Na’ura',
  adminStudioUploadPublishBtn: 'Ɗora a Google Drive & Wallafa a Channel',
  adminStudioPublishingLabel: 'Ana wallafawa a cikin channel...',
  adminStudioSuccessTitle: 'An ɗora bidiyon a Google Drive kuma an wallafa a channel!',
  adminStudioOpenChannelBtn: 'Buɗe Channel ɗin',
  adminStudioExistingTitle: 'Ko Wallafa Bidiyon da Ke Cikin Google Drive',
  adminStudioPickChannelFirstErr: 'Da fatan za a zaɓi channel tukuna.',
  friendsTitle: 'Abokai',
  friendRequestsTitle: 'Buƙatar ƙara aboki',
  confirmFriendBtn: 'Tabbatar',
  deleteRequestBtn: 'Goge',
  addFriendBtn: 'Ƙara aboki',
  removeSuggestionBtn: 'Cire',
  friendRequestSentBtn: 'An aika buƙata',
  cancelRequestBtn: 'Soke',
  yourFriendsTitle: 'Abokanka',
  findFriendsTitle: 'Mutanen da za ka iya sani',
  unfriendBtn: 'Cire aboki',
  noFriendRequestsHint: 'Babu sabuwar buƙatar aboki a yanzu.',
  noFriendsYetTitle: 'Ba ka da abokan da suka tabbatar tukuna',
  noFriendsYetDesc:
    'An ɓoye mutane don kare sirrinka kamar WhatsApp da Facebook. Nemi mutum a Abokai ka danna Ƙara aboki, sai ya Tabbatar kafin ku ga juna ko ku yi hira.',
  findFriendsBtn: 'Nemi Abokai',
  shareFriendLinkBtn: 'Aika Link ɗin Abota',
  friendLinkCopiedToast: 'An kwafi link ɗin abotarka!',
  friendRequestSentToast: 'An aika buƙatar ƙara aboki!',
  friendConfirmedToast: 'An tabbatar da abota! Yanzu za ku iya magana.',
  friendRemovedToast: 'An cire daga jerin abokai.',
  friendsOnlyFeedNotice: 'Rubutun abokan da suka tabbatar kaɗai ake nunawa anan.',
  friendsOnlyLockedTitle: 'Sirrin Abota — Sai An Tabbatar',
  friendsOnlyLockedDesc:
    'An ɓoye wannan shafin har sai an yi addin kuma wanda aka aika wa ya tabbatar da buƙatar aboki.',
  notifFriendRequest: 'ya aiko maka buƙatar ƙara aboki',
  notifFriendAccept: 'ya tabbatar da buƙatar abotarka',
  friendActionErr: 'Ba a iya kammala wannan aikin abota ba. Sake gwadawa.',
  showDismissedSuggestionsBtn: 'Sake nuna waɗanda aka cire',
  hiddenByFriendsFeedTitle: 'An ɓoye rubuce-rubuce sai kun zama abokai',
  hiddenByFriendsFeedDesc:
    'Akwai rubuce-rubuce da bidiyoyi daga wasu asusu, amma na abokan da suka tabbatar kaɗai ake gani. Shiga Abokai ka aika buƙatar ƙara aboki sannan a tabbatar a ɗayan email ɗin.',
  liveMapBtn: 'Taswirar Wuri (Live Map)',
  liveMapTitle: 'Taswirar Inda Abokin Hira Yake',
  liveMapSub: 'Ganin inda kuke kai tsaye cikin wannan hirar',
  liveMapPrivacyNote:
    'Wannan abokin hira kaɗai zai ga wurinka yayin da ka kunna. Kana iya dakatarwa a kowane lokaci.',
  liveMapShareBtn: 'Yaɗa Inda Nake Kai Tsaye',
  liveMapStartingBtn: 'Ana ɗaukar GPS...',
  liveMapStopBtn: 'Dakatar da Yaɗa Wuri',
  liveMapRefreshGpsBtn: 'Sabunta GPS',
  liveMapCenterPartnerBtn: 'Duba Aboki',
  liveMapFitBothBtn: 'Nuna Ku Biyu',
  liveMapOpenGoogleMapsBtn: 'Buɗe a Google Maps',
  liveMapDurationLabel: 'Tsawon Lokaci',
  liveMapDuration15m: 'Minti 15',
  liveMapDuration60m: 'Awa 1',
  liveMapDuration180m: 'Awanni 3',
  liveMapPartnerLiveBadge: 'Yana nuna wuri kai tsaye',
  liveMapPartnerSharingBanner: 'yana nuna inda yake kai tsaye · Duba Taswira',
  liveMapYouSharingBanner: 'Kana yaɗa inda kake kai tsaye',
  liveMapPartnerWaitingTitle: 'Abokin hirar bai fara yaɗa inda yake ba tukuna',
  liveMapPartnerWaitingDesc:
    'Da zaran ya buɗe wannan taswirar ya danna Yaɗa Inda Nake, pin ɗinsa zai riƙa motsi kai tsaye anan.',
  liveMapYouLabel: 'Kai (Wurinka)',
  liveMapAccuracyLabel: 'Daidaito',
  liveMapDistanceLabel: 'Nisa tsakaninku',
  liveMapUpdatedLabel: 'An sabunta',
  liveMapJustNow: 'Yanzu nan',
  liveMapExpiresInLabel: 'Zai ƙare nan da',
  liveMapGeoUnsupportedErr: 'Wannan burauzar ba ta goyon bayan GPS na wuri.',
  liveMapGeoDeniedErr:
    'An hana izinin sanin wuri (Location). Bada izini a saitunan burauzar ka sannan ka sake gwadawa.',
  liveMapGeoUnavailableErr:
    'Ba a sami siginar GPS ba tukuna. Tabbatar Location yana kunne a wayarka ka sake gwadawa.',
  liveMapMissingKeyErr: 'Ba a saita maɓallin Google Maps ba tukuna.',
  liveMapAuthFailedErr:
    'An sami matsalar loda Google Maps. Za ka iya buɗe wurin kai tsaye a manhajar Google Maps.',
  liveMapShareStartedToast: 'An fara yaɗa inda kake kai tsaye cikin wannan hirar.',
  liveMapShareStoppedToast: 'An dakatar da yaɗa wurinka.',
  navLedger: 'Ledger',
  adminLedgerNavBtn: 'Littafin Kasuwanci (Ledger)',
};

const ENGLISH: Translations = {
  appName: 'USY FX',
  createAccount: 'Create Your Account',
  welcomeBack: 'Welcome Back',
  authSignUpSubtitle: 'Join USY FX for trading education, community chats, and AI learning',
  authSignInSubtitle: 'Sign in to your USY FX account',
  fullName: 'Full Name',
  email: 'Email',
  password: 'Password',
  confirmPassword: 'Confirm Password',
  registerBtn: 'REGISTER',
  loginBtn: 'LOGIN',
  continueWithGoogle: 'Continue with Google',
  orDivider: 'OR',
  alreadyHaveAccount: 'Already have an account? Sign In',
  dontHaveAccount: 'Don’t have an account? Sign Up',
  errMissingEmailPass: 'Please enter your Email and Password.',
  errMissingName: 'Please enter your full name.',
  errPasswordMismatch: 'Passwords do not match.',
  verifyEmailTitle: 'Verify Your Email',
  verifyEmailBodyPrefix: 'We sent a verification link to',
  verifyEmailBodySuffix: 'Check your inbox and click the link before continuing.',
  verifyContinueBtn: 'I’ve Verified — Continue',
  checking: 'Checking...',
  resendVerificationBtn: 'Resend Verification Email',
  useAnotherAccount: 'Use another account',
  authMethodEmail: 'Email',
  authMethodPhone: 'Phone Number',
  countryCodeLabel: 'Country Code',
  phoneNumberLabel: 'Phone Number',
  sendOtpBtn: 'SEND VERIFICATION CODE',
  sendingOtpBtn: 'Sending code...',
  otpLabel: 'Verification Code (OTP)',
  verifyOtpBtn: 'VERIFY & SIGN IN',
  changePhoneNumber: 'Change phone number',
  resendOtpBtn: 'Resend Code',
  errMissingPhone: 'Please enter a valid phone number.',
  errMissingOtp: 'Please enter the 6-digit verification code.',
  otpSentInfoPrefix: 'An SMS verification code was sent to',
  navHome: 'Updates',
  navUpdates: 'Updates',
  navAcademy: 'Academy',
  navCommunities: 'Friends',
  navSearch: 'Search',
  navChat: 'Chats',
  navNotifications: 'Alerts',
  navProfile: 'Profile',
  newPost: 'New Post',
  createPost: 'Create Post',
  signOut: 'Sign Out',
  filterAll: 'All',
  filterPrivate: 'Private',
  filterGroups: 'Groups',
  filterChannels: 'Channels',
  newPrivateAction: '+ New Private',
  newGroupAction: '+ New Group',
  newChannelAction: '+ New Channel',
  searchUnifiedPlaceholder: 'Ask USY FX or search chats, groups, channels...',
  askDeepThinkAction: 'Ask USY FX',
  privateChatLabel: 'Private Chat',
  newPrivateChat: 'New Private Chat',
  startPrivateChatHint: 'Pick one member for a private 1-on-1 conversation',
  createGroup: 'Create Group',
  createGroupSub: 'Chat with multiple members together',
  groupNameLabel: 'Group Name',
  groupDescLabel: 'Description (Optional)',
  selectMembersLabel: 'Select Members',
  membersWord: 'members',
  emptyGroupsTitle: 'No Groups yet',
  emptyGroupsDesc: 'Create a group to chat with multiple members together.',
  manageMembersBtn: 'Members',
  createChannel: 'Create Channel',
  createChannelSub: 'Broadcast updates to followers',
  channelNameLabel: 'Channel Name',
  channelDescLabel: 'Channel Description',
  channelReadOnlyHint: 'Only the channel creator can publish updates here.',
  broadcastPlaceholder: 'Post an update to your channel...',
  emptyChannelsDesc: 'Create a channel to broadcast updates to followers, or follow public channels.',
  channelsTitle: 'Channels',
  communityFeedTitle: 'Community Posts',
  toastGroupCreated: 'Group created!',
  toastChannelCreated: 'Channel created!',
  whatsOnMind: 'What would you like to share?',
  postAction: 'Post',
  emptyFeedTitle: 'Welcome to USY FX!',
  emptyFeedDesc:
    'There are no posts in the feed yet. Publish your first post to start the conversation.',
  createFirstPost: 'Create First Post',
  share: 'Share',
  deepThink: 'USY FX',
  hideInsight: 'Hide Insight',
  deepThinkInsightHeader: 'USY FX · Insight',
  analyzingPost: 'Analyzing this post carefully...',
  commentsTitle: 'Comments',
  noComments: 'No comments yet. Be the first to reply.',
  commentAsPrefix: 'Write a comment as',
  send: 'Send',
  newPostTitle: 'New Post',
  postingAs: 'Posting as',
  postPlaceholder: 'What would you like to share?',
  showDraftHelper: 'Use USY FX to draft or refine',
  hideDraftHelper: 'Hide USY FX post assistant',
  draftPromptPlaceholder: 'Describe your idea (e.g. Community unity)...',
  draftPostBtn: 'Draft Post',
  thinkingBtn: 'Thinking...',
  cancel: 'Cancel',
  publish: 'Publish',
  searchPeoplePlaceholder: 'Search people...',
  noSearchResultsPrefix: 'No members found matching',
  noSearchResultsHint: 'Try searching by another name or handle.',
  followersWord: 'followers',
  followBtn: 'Follow',
  followingBtn: 'Following',
  conversationsTitle: 'Conversations',
  tapToChat: 'Tap to chat',
  deepThinkTitle: 'USY FX AI',
  deepThinkTagline: 'AI Learning · Trading & Q&A',
  deepThinkHeaderSub: 'AI learning assistant · Hausa & English',
  deepThinkWelcome:
    'Welcome to USY FX. Ask me any question about trading education, market concepts, technology, math, or community topics—in Hausa or English.',
  emptyChatTitlePrefix: 'Start a conversation with',
  emptyChatHint: 'Write a message below to say hello.',
  deepThinkTyping: 'USY FX is thinking...',
  askDeepThinkPlaceholder: 'Ask USY FX (Hausa or English)...',
  writeMessagePlaceholder: 'Write a message...',
  fullChat: 'Full Chat',
  deepThinkPanelDesc:
    'USY FX assistant for trading education, Hausa/English insights, and step-by-step analysis.',
  askHighThinkingBtn: 'Ask USY FX',
  thinkingShort: 'Thinking...',
  answerHeader: 'Answer (USY FX)',
  peopleOnAlAmana: 'People on USY FX',
  notificationsTitle: 'Notifications',
  unreadUpdatesWord: 'unread updates',
  allCaughtUp: 'All caught up',
  markAllRead: 'Mark all read',
  noNotifications: 'No notifications yet.',
  notifNew: 'New',
  notifLiked: 'liked your post',
  notifFollowed: 'followed you',
  notifCommented: 'commented on your post',
  postsStat: 'Posts',
  followersStat: 'Followers',
  followingStat: 'Following',
  editProfile: 'Edit Profile',
  editProfileSub: 'Update your photo, name, and bio',
  profilePhotoLabel: 'Profile Photo',
  uploadPhotoBtn: 'Upload Photo',
  removePhotoBtn: 'Remove',
  onlineLabel: 'Online',
  msgSendingLabel: 'Sending...',
  msgSentLabel: 'Sent',
  msgReadLabel: 'Read',
  msgFailedLabel: 'Not sent',
  msgRetryBtn: 'Retry',
  msgCancelSendBtn: 'Cancel',
  settingsTitle: 'Settings',
  aboutApp: 'About App',
  signOutSub: 'Sign out of your account',
  yourPosts: 'Your Posts',
  noUserPosts: 'You have not published any posts yet.',
  displayNameLabel: 'Display Name',
  bioLabel: 'Bio',
  save: 'Save',
  saving: 'Saving...',
  appearanceTitle: 'Appearance',
  appearanceDesc: 'Switch between Light and Dark theme',
  lightLabel: 'Light',
  darkLabel: 'Dark',
  languageTitle: 'Language',
  languageDesc: 'Choose Hausa or English for the interface',
  hausaName: 'Hausa',
  englishName: 'English',
  aboutTitle: 'About USY FX',
  aboutBody:
    'USY FX is a trading education and community platform powered by Firebase Authentication and Cloud Firestore for real-time chats, study groups, VIP channels, and USY FX AI learning in Hausa and English. (USY FX Community & Education Platform — operated under World Connection)',
  toastPostPublished: 'Post published!',
  toastCopiedPrefix: 'Copied post from',
  toastProfileSaved: 'Profile updated!',
  toastLanguageChanged: 'Language switched to English',
  connectingApp: 'Connecting USY FX...',
  voiceMessageLabel: 'Voice message',
  recordingVoice: 'Recording voice...',
  cancelRecording: 'Cancel',
  sendVoiceNote: 'Send voice message',
  voiceMicLabel: 'Record voice message',
  voiceTooLargeErr: 'Voice message is too long (max 60s).',
  micPermissionErr: 'Microphone access was denied or unavailable.',
  camPermissionErr: 'Camera or microphone access was denied or unavailable.',
  audioCallBtn: 'Audio Call',
  videoCallBtn: 'Video Call',
  incomingAudioCall: 'Incoming Audio Call',
  incomingVideoCall: 'Incoming Video Call',
  callingStatus: 'Calling...',
  connectingCallStatus: 'Connecting...',
  connectedCallStatus: 'Connected',
  callEndedStatus: 'Call ended',
  callDeclinedStatus: 'Call declined',
  answerCallBtn: 'Answer',
  declineCallBtn: 'Decline',
  endCallBtn: 'End',
  muteMicBtn: 'Mute',
  unmuteMicBtn: 'Unmute',
  cameraOffBtn: 'Cam Off',
  cameraOnBtn: 'Cam On',
  flipCameraBtn: 'Flip',
  sponsoredLabel: 'Sponsored',
  manageSponsoredBtn: 'Sponsored Ads',
  sponsoredModalTitle: 'Manage Sponsored Posts',
  sponsoredModalSub:
    'Publish paid business promotions pinned at the top of Updates',
  businessNameLabel: 'Business Name',
  adHeadlineLabel: 'Headline',
  adBodyLabel: 'Promotion Details',
  ctaLabelField: 'Button Text (e.g. Chat on WhatsApp)',
  actionUrlLabel: 'Action Link (https://wa.me/... or Website)',
  publishAdBtn: 'Publish Ad',
  adStatusActive: 'Active',
  adStatusPaused: 'Paused',
  pauseAdBtn: 'Pause',
  resumeAdBtn: 'Resume',
  deleteAdBtn: 'Delete',
  noSponsoredAds: 'No sponsored posts yet. Create your first promotion above.',
  toastAdPublished: 'Sponsored post published!',
  errInvalidUrl: 'Link must start with https:// or http://',
  adMediaLabel: 'Ad Video or Photo (Optional)',
  adPhotoBtn: 'Ad Photo',
  adVideoBtn: 'Ad Video (up to 20m)',
  vipBadge: 'VIP',
  vipChannelToggleLabel: 'VIP Channel (Paid Access)',
  vipChannelToggleHint:
    'Only approved paying subscribers can read broadcasts',
  vipPriceLabelField: 'Price (e.g. ₦2,000 / month)',
  vipPaymentInfoField: 'Payment Info (Paystack link or Bank + WhatsApp)',
  vipPaymentInfoPlaceholder:
    'Example: Pay ₦2,000 via https://paystack.com/pay/... or Bank transfer + send receipt in chat',
  vipLockedTitle: 'VIP Channel — Paid Subscribers Only',
  vipLockedDesc:
    'To unlock broadcasts in this VIP channel, complete the payment below and message the creator to activate your VIP access.',
  vipHowToPayTitle: 'Payment Instructions',
  vipOpenPaymentLink: 'Open Payment Link',
  vipCopyPaymentInfo: 'Copy Payment Info',
  vipCopiedToast: 'Payment details copied!',
  vipWaitingActivation:
    'Already paid? Send your receipt to the channel creator to unlock access.',
  vipMessageCreatorBtn: 'Message Creator',
  manageVipBtn: 'VIP Members',
  vipMembersTitle: 'Manage VIP Channel',
  vipMembersSub: 'Approve paying members or update price & payment info',
  grantVipBtn: 'Grant VIP',
  revokeVipBtn: 'Revoke VIP',
  vipActiveBadge: 'VIP Unlocked',
  vipBroadcastHint:
    'VIP Channel · Broadcasts are visible only to approved VIP members.',
  vipSettingsSaved: 'VIP settings updated!',
  vipMemberLimitNote:
    'Up to 49 VIP subscribers supported per VIP channel.',
  vipDaysWord: 'days',
  vipAutoLockBanner: '1-Month VIP · Auto-locks in',
  vipExpiredTitle: '1-Month VIP Subscription Expired',
  vipExpiredDesc:
    'This VIP channel automatically locked after 30 days. Complete renewal payment and submit a new receipt to unlock access.',
  vipExpiredBadge: 'Expired',
  vipRenewBtn: 'Renew (+1 Month)',
  vipSubmitReceiptTitle: 'Submit Payment Receipt for Verification',
  vipAmountPaidLabel: 'Amount Paid',
  vipReferenceLabel: 'Transfer Reference / Sender Name',
  vipNoteLabel: 'Note (Optional)',
  vipReceiptImageLabel: 'Receipt Screenshot',
  vipPickReceiptBtn: 'Upload Receipt Image',
  vipChangeReceiptBtn: 'Change Image',
  vipSubmitReceiptBtn: 'Verify & Submit Receipt',
  vipVerifyingReceiptBtn: 'Screening receipt...',
  vipReceiptSentToast:
    'Receipt submitted! The creator will confirm bank alert and unlock 30 days.',
  vipReceiptsTab: 'Receipts',
  vipMembersTab: 'Members & Price',
  vipPendingStatus: 'Pending Review',
  vipApprovedStatus: 'Approved · 30 Days Active',
  vipRejectedStatus: 'Receipt Rejected',
  vipVerdictMatch: 'Verified Match',
  vipVerdictReview: 'Needs Manual Check',
  vipVerdictMismatch: 'Mismatch Detected',
  vipVerdictUnavailable: 'Not Screened',
  vipApproveAndGrantBtn: 'Approve & Unlock (30d)',
  vipRejectReceiptBtn: 'Reject',
  vipNoReceiptsYet: 'No payment receipts submitted yet.',
  vipSafetyTip:
    'Automated screening checks the receipt screenshot and amount, while your 1-tap approval after checking your bank alert protects against fake screenshots.',
  vipErrNeedAmountOrImage:
    'Please enter the amount paid or upload a receipt image.',
  vipBillingTypeLabel: 'VIP Billing Type',
  vipBillingMonthlyLabel: 'Monthly (30 Days)',
  vipBillingMonthlyHint: 'Auto-locks after 30 days until renewed',
  vipBillingOnceLabel: 'One-Time Payment (Lifetime)',
  vipBillingOnceHint: 'Pay once for permanent VIP access with no expiry',
  vipOnceBadge: 'Lifetime VIP',
  vipLifetimeBanner: 'Lifetime VIP · One-Time Payment',
  vipLockedOnceDesc:
    'This is a one-time payment VIP channel. Pay once and submit your receipt to unlock permanent lifetime access.',
  vipApproveLifetimeBtn: 'Approve & Unlock (Lifetime)',
  vipApprovedLifetimeStatus: 'Approved · Lifetime VIP',
  vipReceiptSentOnceToast:
    'Receipt submitted! The creator will confirm bank alert and unlock lifetime VIP.',
  channelTierLabel: 'Channel Pricing',
  channelTierFreeLabel: 'Free',
  channelTierPaidLabel: 'Paid (VIP / Course)',
  vipBillingWeeklyLabel: 'Weekly (7 Days)',
  vipBillingWeeklyHint: '7 days access until renewed',
  vipWeeklyBadge: 'Weekly',
  vipMonthlyShort: 'Monthly',
  vipOnceShort: 'One-time',
  priceNgnLabel: 'Price in Naira (NGN, minimum ₦100)',
  errMinPriceNgn: 'Minimum channel price is ₦100 NGN.',
  creatorBankSectionTitle: 'Creator Bank Payout Details',
  bankNameLabel: 'Bank Name',
  accountNumberLabel: 'Account Number',
  accountNameLabel: 'Account Name',
  errBankDetailsRequired:
    'Please enter Bank Name, Account Number (at least 6 digits), and Account Name.',
  payAndJoinBtn: 'Pay & Join',
  renewAndJoinBtn: 'Renew & Join',
  processingPaystackBtn: 'Opening Paystack...',
  verifyingPaystackBtn: 'Verifying payment...',
  paystackSuccessToast: 'Payment verified! Channel access unlocked.',
  paystackEmailLabel: 'Email for Paystack Receipt',
  paystackEmailPlaceholder: 'you@example.com',
  paystackMissingKeyErr:
    'Paystack public key (VITE_PAYSTACK_PUBLIC_KEY) is not configured yet. Please add it to your environment variables.',
  paystackSecuredNote:
    'Secured live checkout via Paystack (Card, Bank Transfer, USSD)',
  manualTransferToggle: 'Or submit manual transfer receipt',
  creatorEarningsTitle: 'Creator Earnings',
  creatorEarningsSub: '90% creator share · 10% USY FX platform fee',
  totalPaidMembersLabel: 'Total Paid Members',
  creatorBalanceLabel: 'Your 90% Balance',
  grossRevenueLabel: 'Gross Sales',
  platformFeeNoteLabel: 'Platform Fee (10%)',
  requestedPayoutTotalLabel: 'Requested Payouts',
  requestPayoutBtn: 'Request Payout',
  requestingPayoutBtn: 'Submitting request...',
  payoutRequestedToast: 'Payout request recorded! Our team will process it shortly.',
  errNoPayoutBalance: 'You need at least ₦100 available balance to request a payout.',
  saveBankDetailsBtn: 'Save Bank Details',
  bankDetailsSavedToast: 'Payout bank details saved!',
  recentPayoutsTitle: 'Payout Request History',
  payoutStatusPending: 'Pending',
  payoutStatusPaid: 'Paid',
  payoutStatusProcessing: 'Processing',
  payoutStatusRejected: 'Rejected',
  vipAutoLockWeeklyBanner: 'Weekly VIP · Auto-locks in',
  vipExpiredWeeklyDesc:
    'Your 7-day weekly pass has expired. Renew below with Paystack to restore channel access.',
  selectBankLabel: 'Select Nigerian Bank',
  verifyAccountBtn: 'Verify Account',
  verifyingAccountBtn: 'Verifying...',
  accountVerifiedLabel: 'Bank account verified',
  autoSplitActiveBadge: '90% Auto-Payout Active (Paystack Subaccount)',
  autoSplitPendingBadge: 'Select a bank and save to enable instant 90% Paystack payouts',
  autoSettledBalanceLabel: 'Sent Direct to Bank (90%)',
  adminPayoutsTitle: 'Creator Payout Requests (Admin)',
  adminPayoutsSub: 'Send automated Paystack transfers or mark creator payouts as paid',
  adminPayNowBtn: 'Pay via Paystack',
  adminMarkPaidBtn: 'Mark Paid',
  adminRejectPayoutBtn: 'Reject',
  adminNoPendingPayouts: 'No pending creator payout requests.',
  payoutProcessingToast: 'Paystack transfer initiated to your bank account!',
  payoutInstantFailedFallbackToast:
    'Payout request recorded! Platform admin will complete the transfer shortly.',
  paystackKeysMissingBanner:
    'Paystack API keys (PAYSTACK_SECRET_KEY and VITE_PAYSTACK_PUBLIC_KEY) are not configured in App Secrets yet. Account verification, 90% automatic subaccount splits, and Paystack checkout will activate once added.',
  paystackKeysMissingSaveNote:
    'Bank details were saved, but the Paystack 90% split subaccount could not be linked yet because PAYSTACK_SECRET_KEY is not configured.',
  translateBtn: 'Translate',
  translatingLabel: 'Translating...',
  translatedToPrefix: 'Translated to',
  hideTranslationBtn: 'Hide',
  transcribeBtn: 'Transcribe',
  transcribingLabel: 'Transcribing...',
  transcriptLabel: 'Voice Transcript',
  hideTranscriptBtn: 'Hide',
  summarizeChatBtn: 'Summarize Chat',
  summarizeShortBtn: 'Summarize',
  summarizingLabel: 'Summarizing...',
  chatSummaryTitle: 'Recent Chat Summary',
  summaryMessagesWord: 'messages',
  summaryEmptyErr: 'No messages to summarize yet.',
  inviteLinkTitle: 'Invite Link',
  groupInviteReadyTitle: 'Group Created · Invite Link',
  channelInviteReadyTitle: 'Channel Created · Invite Link',
  inviteLinkDesc:
    'Share this link with friends or followers so they can join directly:',
  copyInviteLinkBtn: 'Copy Link',
  shareInviteLinkBtn: 'Share Link',
  linkCopiedToast: 'Invite link copied!',
  openRoomBtn: 'Open Now',
  joiningViaLinkToast: 'Opening invite link...',
  joinedGroupToast: 'Joined group!',
  joinedChannelToast: 'Channel opened!',
  inviteNotFoundErr: 'That group or channel could not be found.',
  groupFullErr: 'This group has reached the 50-member limit.',
  shorteningLinkLabel: 'Shortening link...',
  installAppTitle: 'Install USY FX',
  installAppSubtitle: 'Add to your home screen for a fast, full-screen native experience',
  installAppIosHint: 'Tap Share → Add to Home Screen in Safari on iPhone/iPad',
  installAppBtn: 'Install App',
  dismissInstallLabel: 'Dismiss install prompt',
  installIosModalTitle: 'Add to iPhone Home Screen',
  installIosStep1Title: 'Tap the Share button in Safari',
  installIosStep1Desc: 'Look for the square-with-arrow Share icon at the bottom or top of Safari.',
  installIosStep2Title: 'Tap "Add to Home Screen"',
  installIosStep2Desc: 'Scroll down the menu, select "Add to Home Screen", then tap "Add".',
  installIosGotItBtn: 'Got It',
  installAppProfileSub: 'Launch full-screen without browser bars',
  enableNotificationsTitle: 'Enable Real-Time Alerts',
  enableNotificationsDesc: 'Get instant sound & notification alerts whenever new messages arrive',
  enableNotificationsBtn: 'Enable Notifications',
  dismissNotifLabel: 'Dismiss notification prompt',
  notifRowLabel: 'Device Notifications',
  notifRowOnSub: 'Enabled · Alerts active for new messages',
  notifRowOffSub: 'Off · Tap to enable message alerts',
  notifRowBlockedSub: 'Blocked in browser · Allow in Site Settings',
  notifSoundLabel: 'Notification Sound',
  notifSoundOnSub: 'Play chime when new messages arrive',
  notifSoundOffSub: 'Muted',
  notifEnabledToast: 'Notifications enabled!',
  notifDisabledToast: 'Device notifications turned off.',
  notifBlockedToast: 'Notifications are blocked by your browser — allow them in Site Settings.',
  notifWelcomeBody: 'USY FX alerts are active! You will receive alerts for new messages.',
  notifNewMessageFromPrefix: 'New message from',
  notifNewChannelPostPrefix: 'New update in',
  photoBtn: 'Photo',
  shortVideoBtn: 'Short Video',
  shortVideosFilter: 'Short Videos',
  photosFilter: 'Photos',
  allPostsFilter: 'All',
  shortVideoDurationHint: 'Video up to 20 minutes (≤ 100MB)',
  videoTooLongErr: 'Video exceeds 20 minutes. Please pick a clip up to 20 minutes.',
  videoTooLargeErr:
    'File size is too large (max 100MB). Please trim the clip and try again.',
  invalidMediaErr: 'Unsupported photo or video format. Please choose JPG/PNG/WebP or MP4/WebM.',
  compressingVideoLabel: 'Optimizing video...',
  uploadingMediaLabel: 'Uploading...',
  tapToPlayVideo: 'Tap to play short video',
  loadingVideoLabel: 'Loading video...',
  removeMediaBtn: 'Remove',
  deletePostBtn: 'Delete',
  confirmDeletePostBtn: 'Confirm Delete',
  toastPostDeleted: 'Post deleted!',
  emptyFilteredMediaTitle: 'Nothing posted here yet',
  emptyFilteredMediaDesc: 'Upload a photo or short video to share with the community.',
  attachMediaBtn: 'Photo / Video',
  chatPhotoLabel: '📷 Photo',
  chatVideoLabel: '🎥 Video',
  chatVideoBtn: 'Video (up to 3m)',
  channelVideoBtn: 'Video (up to 20m)',
  channelVideoLimitHint: 'Channel creators: photos & videos up to 20 min (free up to 200MB)',
  chatVideoTooLongErr: 'Video exceeds 3 minutes. Choose a clip ≤ 3 minutes.',
  channelVideoTooLongErr: 'Channel video exceeds 20 minutes. Choose a video ≤ 20 minutes.',
  chatVideoTooLargeErr: 'Video file exceeds size limit (max 200MB). Please compress or trim it and try again.',
  storageLargeVideoBlockedErr:
    'Video exceeds the 200MB free upload limit. Please trim or compress it below 200MB.',
  communityPostsSubTab: 'Community Posts',
  youtubeVideosSubTab: 'YouTube Videos',
  ytTabTitle: 'Watch YouTube Videos',
  ytTabSubtitle: 'Search and watch YouTube videos directly inside USY FX',
  ytSearchPlaceholder: 'Search videos, paste a YouTube link, or Channel ID (UC...)',
  ytSearchBtn: 'Search',
  ytRefreshBtn: 'Refresh',
  ytAllChannelsChip: 'All Channels',
  ytNowPlayingLabel: 'Now Playing',
  ytDirectVideoTitle: 'YouTube Video',
  ytLoadingLabel: 'Loading YouTube videos...',
  ytNoVideosTitle: 'No matching videos found',
  ytNoVideosDesc: 'Try another search term, choose a curated channel above, or paste a YouTube link or Channel ID.',
  ytLoadErrorFallback: 'Unable to load YouTube videos right now. Please try again.',
  ytApiNotEnabledNotice:
    'YouTube Data API v3 is not enabled on this API key yet — showing free, zero-quota YouTube RSS channel feeds smoothly.',
  ytApiQuotaNotice:
    'YouTube API daily quota is temporarily reached — showing free, zero-quota RSS channel feeds.',
  ytRssModeNotice:
    'Showing fresh videos from free zero-quota YouTube channel feeds. You can also paste any YouTube link or Channel ID (UC...).',
  reelsModeBtn: 'Reels Mode',
  reelsAutoNextOn: 'Auto-Next: On',
  reelsAutoNextOff: 'Auto-Next: Off',
  reelsSwipeHint: 'Swipe up or down anytime for next video',
  reelsPrevBtn: 'Previous video',
  reelsNextBtn: 'Next video',
  reelsEndReached: 'You reached the end of the videos',
  reelsWatchAgain: 'Replay from Start',
  reelsMuteBtn: 'Mute',
  reelsUnmuteBtn: 'Unmute',
  buyDataNavBtn: 'Data & Airtime',
  buyDataTitle: 'Buy Data & Airtime',
  buyDataSubtitle: 'Instant MTN, Airtel, Glo & 9mobile bundles & recharge via USY FX',
  buyDataTabBuy: 'Buy Data / Airtime',
  buyDataTabHistory: 'Transactions',
  walletBalanceLabel: 'Data Wallet Balance',
  fundWalletBtn: 'Fund Wallet',
  fundWalletTitle: 'Fund Data Wallet via Paystack',
  fundWalletAmountLabel: 'Amount (₦)',
  fundWalletConfirmBtn: 'Pay with Paystack',
  fundWalletExactHint: 'When paying via Bank Transfer/OPay, transfer the exact NGN amount shown on Paystack.',
  fundingWalletLabel: 'Verifying...',
  walletFundedSuccess: 'Wallet funded successfully!',
  selectNetworkLabel: 'Select Network',
  selectPlanLabel: 'Choose Data Plan',
  dataPhoneLabel: 'Recipient Phone Number (11 digits)',
  phoneNumberPlaceholder: 'e.g. 08012345678',
  phoneInvalidErr: 'Enter a valid 11-digit Nigerian phone number (e.g., 08012345678).',
  buyDataSubmitBtn: 'Pay from Wallet',
  buyingDataLabel: 'Debiting wallet & sending data...',
  buyWithPaystackBtn: 'Pay Directly via Paystack',
  adminDirectSmePlugToggle: 'Use USY FX merchant balance directly (Admin — skips user wallet)',
  insufficientWalletHint: 'Your wallet balance is not enough for this purchase. You must tap "Fund Wallet" above to add money to your wallet before buying data or airtime.',
  paystackMinAmountHint: 'Direct Paystack checkout requires ₦100 minimum. Fund your wallet with ₦100+ to buy smaller bundles or ₦50 airtime.',
  refreshPlansBtn: 'Refresh Plans',
  plansLoadingLabel: 'Loading live data plans...',
  noPlansForNetwork: 'No data plans available for this network right now.',
  smePlugNotConfiguredNotice: 'No live VTU API key is set in server Secrets yet (BILALSADASUB_API_KEY, VTPASS_API_KEY + VTPASS_SECRET_KEY, or SMEPLUG_API_KEY). No sample or mock plans are displayed.',
  receiptTitle: 'Data Purchase Receipt',
  receiptRefLabel: 'Reference',
  receiptProviderRefLabel: 'USY FX Ref',
  receiptNetworkLabel: 'Network',
  receiptPlanLabel: 'Bundle / Airtime',
  receiptPhoneLabel: 'Phone Number',
  receiptAmountLabel: 'Amount',
  receiptStatusLabel: 'Status',
  buyAnotherDataBtn: 'Buy Another Bundle',
  txHistoryEmptyTitle: 'No VTU transactions yet',
  txHistoryEmptyDesc: 'Your wallet deposits, data bundles, and airtime purchases will appear here.',
  txTypeTopup: 'Wallet Top-up',
  txTypePurchase: 'Data / Airtime Purchase',
  serviceTypeData: 'Buy Data',
  serviceTypeAirtime: 'Buy Airtime',
  airtimeAmountLabel: 'Airtime Amount (₦50 - ₦50,000)',
  airtimeAmountHint: 'Deducted immediately from your wallet just like a bank transfer.',
  buyAirtimeSubmitBtn: 'Buy Airtime from Wallet',
  buyingAirtimeLabel: 'Debiting wallet & sending airtime...',
  receiptAirtimeTitle: 'Airtime Purchase Receipt',
  buyAnotherAirtimeBtn: 'Buy More Airtime',
  walletRefundedNotice: 'Delivery failed — your wallet has been refunded automatically.',
  servicesHubNavBtn: 'Services Hub',
  servicesHubTitle: 'Paid Services & Marketplace',
  servicesHubSubtitle: 'Utility Bills, Pro AI, Escrow Marketplace, Verified Badge & Paid Courses',
  serviceTabBills: 'Bills & PINs',
  serviceTabProAi: 'Pro AI',
  serviceTabEscrow: 'Escrow Market',
  serviceTabVerified: 'Blue Badge',
  serviceTabCourses: 'Courses',
  payFromWalletBtn: 'Pay from Wallet',
  payViaPaystackBtn: 'Pay via Paystack',
  billsElectricityTab: 'Electricity',
  billsTvTab: 'Cable TV',
  billsExamTab: 'Exam PINs',
  billsProviderLabel: 'Select Provider',
  billsPackageLabel: 'Select Package / Plan',
  billsAccountRefLabel: 'Meter / IUC / Profile ID',
  billsMeterPlaceholder: 'Enter meter number or smartcard IUC...',
  billsVerifyBtn: 'Verify Account',
  billsVerifyingBtn: 'Verifying...',
  billsAutoVerifyingHint: 'Auto-verifying account details...',
  billsLiveVerifiedBadge: 'Verified Live Account',
  billsServiceFeeLabel: 'Service Fee',
  billsTotalLabel: 'Total Due',
  billsQueueNotice: 'USY FX automated billing is not active yet — paid orders route straight to the Admin queue for verified token/PIN delivery or instant wallet refund.',
  billsMyOrdersTitle: 'Your Utility & Exam Orders',
  billsAdminQueueTitle: 'Pending Bills Queue (Admin)',
  billsTokenLabel: 'Token / PIN',
  billsDeliverBtn: 'Deliver Token',
  billsRefundBtn: 'Refund Wallet',
  billsOrderSubmittedToast: 'Bill order submitted!',
  proAiTitle: 'Pro AI Assistant',
  proAiSub: 'ATS CV Builder, Ad Copywriter, Pro EN↔HA Translator & WAEC/JAMB Tutor',
  proAiPassActiveBanner: '30-Day Pro AI Pass active — unlimited access!',
  proAiBuyPassBtn: 'Unlock 30-Day Pass (₦1,500)',
  proAiTaskCv: 'CV & Cover Letter (₦200)',
  proAiTaskAd: 'Business Ad Copy (₦150)',
  proAiTaskTranslate: 'Pro Translator EN↔HA (₦100)',
  proAiTaskTutor: 'WAEC / JAMB Tutor (₦150)',
  proAiPromptPlaceholder: 'Enter your career details, product offer, text to translate, or exam question...',
  proAiRunTaskBtn: 'Generate with Pro AI',
  proAiRunningLabel: 'Pro AI is crafting your result...',
  proAiOutputLabel: 'Pro AI Output',
  verifiedBadgeTitle: 'Verified Blue Badge',
  verifiedBadgeSub: 'Display a trusted checkmark across profiles, feed posts, channels & marketplace',
  verifiedActiveLabel: 'Your Account Is Verified!',
  verifiedMonthlyPlan: 'Monthly · ₦1,000 / 30 Days',
  verifiedAnnualPlan: 'Annual · ₦10,000 / 365 Days (Save ₦2,000)',
  verifiedGetBtn: 'Activate Blue Badge',
  verifiedMemberTag: 'Verified',
  escrowTitle: 'Escrow Marketplace',
  escrowSub: 'Funds stay safely locked in escrow until the buyer confirms delivery',
  escrowBrowseTab: 'Browse Market',
  escrowSellTab: 'Sell Item',
  escrowOrdersTab: 'My Escrow Orders',
  escrowBuyProtectedBtn: 'Buy with Escrow Protection',
  escrowHeldLabel: 'Held in Escrow',
  escrowShippedLabel: 'Shipped / Sent',
  escrowReleasedLabel: 'Released to Seller',
  escrowDisputedLabel: 'Disputed',
  escrowRefundedLabel: 'Refunded to Buyer',
  escrowMarkShippedBtn: 'Mark as Shipped',
  escrowConfirmReleaseBtn: 'Confirm Delivery & Release Funds',
  escrowDisputeBtn: 'Raise Dispute',
  escrowFeeNote: '95% released to seller on delivery confirmation · 5% escrow safety fee.',
  coursesTitle: 'Paid Courses & Workshops',
  coursesSub: 'Learn high-income skills or monetize structured lessons (90% creator share)',
  coursesBrowseTab: 'Browse Courses',
  coursesCreateTab: 'Create Course',
  coursesEnrollBtn: 'Enroll & Unlock Lessons',
  coursesEnrolledBadge: 'Enrolled',
  coursesAddLessonBtn: 'Add Lesson',
  coursesFeeNote: '90% instructor share · 10% USY FX platform fee.',
  coursesUploadVideoBtn: 'Upload Video (up to 4 hrs · 100 MB)',
  coursesUploadingVideo: 'Uploading lesson video...',
  coursesVideoAttached: 'Lesson video attached & ready',
  coursesYoutubeDetected: 'YouTube video detected — plays inline',
  coursesRemoveVideoBtn: 'Remove Video',
  coursesVideoUrlPlaceholder: 'Paste YouTube (Unlisted), Google Drive, or Vimeo link (https://...)',
  coursesOpenLessonsBtn: 'Open Course Lessons',
  coursesHideLessonsBtn: 'Hide Lessons',
  coursesCreatorBadge: 'Your Course',
  coursesNoCoursesYet: 'No courses published yet',
  coursesPublishBtn: 'Publish Paid Course',
  coursesTitleLabel: 'Course Title',
  coursesPriceLabel: 'Enrollment Price (NGN, min ₦100)',
  coursesCategoryLabel: 'Category',
  coursesOverviewLabel: 'Course Overview',
  coursesLesson1Header: 'Lesson 1 (Locked behind Paywall)',
  coursesCurriculumLabel: 'Curriculum Outline',
  coursesAddNewLessonHeader: 'Add New Lesson',
  coursesSaveLessonBtn: 'Save Lesson',
  coursesOpenExternalVideo: 'Open Video Link',
  coursesVideoUploadHint: 'Upload MP4/MOV/WebM up to 4 hrs (max 100 MB) or paste a video link.',
  coursesLessonsCountLabel: 'lessons',
  coursesEnrolledCountLabel: 'enrolled',
  coursesLongVideoTip:
    'For 1+ hour videos over 100 MB: upload to YouTube as "Unlisted" or Google Drive and paste the link below — it plays right inside the paid lesson.',
  coursesDriveDetected: 'Google Drive video detected — plays inline',
  coursesVimeoDetected: 'Vimeo video detected — plays inline',
  coursesDriveBtn: 'Google Drive (1+ hr)',
  coursesDriveConnectBtn: 'Sign in with Google Drive',
  coursesDriveDisconnectBtn: 'Disconnect',
  coursesDriveUploadNewBtn: 'Upload Video to Drive',
  coursesDrivePickExistingBtn: 'Pick from My Drive',
  coursesDriveSearchPlaceholder: 'Search Drive videos...',
  coursesDriveEmpty: 'No videos found in your Google Drive.',
  coursesDrivePrivateWarn:
    'This video is private in Google Drive. Open Drive and set Share → Anyone with the link (Viewer) so enrolled students can watch.',
  coursesDriveConfirmTitle: 'Confirm Google Drive Upload & Sharing',
  coursesDriveConfirmDesc:
    'This will upload the selected video to your Google Drive and enable link viewing so enrolled students can watch it inside this lesson.',
  coursesDriveConfirmBtn: 'Confirm & Upload to Drive',
  coursesDriveUploadingLabel: 'Uploading video to Google Drive...',
  coursesDriveConnectedAs: 'Drive connected:',
  adminDriveBadge: 'Admin Drive',
  adminDriveCourseHint:
    'As Admin, connect your Google Drive to create dedicated folders, upload videos, and publish them into any creator course or VIP channel.',
  adminDriveAddLessonBtn: 'Admin: Add Lesson / Drive',
  creatorSendEmailDriveBtn: 'Send Video via Admin Email',
  creatorSendEmailDriveTitle: 'Send Large Video for Admin Google Drive Hosting',
  creatorSendEmailCourseDesc:
    'For long or large videos (over 100 MB), email your video to Admin (usmanwadaalamin@gmail.com) with your course details. Admin will upload it to Google Drive and attach it to your course.',
  creatorSendEmailChannelDesc:
    'For long VIP Channel videos, email your video to Admin (usmanwadaalamin@gmail.com) with your VIP Channel name. Admin will upload it to Google Drive and publish or link it in your VIP Channel.',
  creatorEmailActionBtn: 'Email Video to Admin',
  creatorCopyAdminEmailBtn: 'Copy Admin Email',
  adminChannelDriveBtn: 'Admin: Google Drive',
  adminChannelDriveInsertBtn: 'Insert Link in Broadcast',
  adminChannelDrivePostBtn: 'Post to Channel',
  adminDriveStudioBtn: 'Drive VIP',
  adminDriveStudioTitle: 'Admin Studio: Upload Video to VIP Channel',
  adminDriveStudioSub:
    'Pick any VIP Channel, upload your video to Admin Google Drive, and publish straight into the channel.',
  adminStudioSelectChannelLabel: '1. Select Target Channel (VIP Channels)',
  adminStudioVipOnlyFilter: 'VIP Channels',
  adminStudioAllChannelsFilter: 'All Channels',
  adminStudioSearchChannels: 'Search channel or creator...',
  adminStudioNoChannels: 'No matching channels found.',
  adminStudioCaptionLabel: '2. Video Title / Broadcast Caption (Optional)',
  adminStudioCaptionPlaceholder: 'e.g. Lesson 1 - Full HD Video',
  adminStudioPickFileBtn: 'Choose Video from Device',
  adminStudioUploadPublishBtn: 'Upload to Google Drive & Post to Channel',
  adminStudioPublishingLabel: 'Publishing to channel...',
  adminStudioSuccessTitle: 'Uploaded to Google Drive and published to channel!',
  adminStudioOpenChannelBtn: 'Open Channel',
  adminStudioExistingTitle: 'Or Post an Existing Google Drive Video',
  adminStudioPickChannelFirstErr: 'Please select a target channel first.',
  friendsTitle: 'Friends',
  friendRequestsTitle: 'Friend Requests',
  confirmFriendBtn: 'Confirm',
  deleteRequestBtn: 'Delete',
  addFriendBtn: 'Add Friend',
  removeSuggestionBtn: 'Remove',
  friendRequestSentBtn: 'Request Sent',
  cancelRequestBtn: 'Cancel',
  yourFriendsTitle: 'Your Friends',
  findFriendsTitle: 'People You May Know',
  unfriendBtn: 'Unfriend',
  noFriendRequestsHint: 'No pending friend requests right now.',
  noFriendsYetTitle: 'No confirmed friends yet',
  noFriendsYetDesc:
    'People are hidden for privacy like WhatsApp and Facebook. Send a friend request in Friends and wait for confirmation before chatting, calling, or viewing posts.',
  findFriendsBtn: 'Find Friends',
  shareFriendLinkBtn: 'Share Friend Link',
  friendLinkCopiedToast: 'Friend invite link copied!',
  friendRequestSentToast: 'Friend request sent!',
  friendConfirmedToast: 'Friend confirmed! You can now chat and call.',
  friendRemovedToast: 'Removed from friends.',
  friendsOnlyFeedNotice: 'Only posts from confirmed friends are shown here.',
  friendsOnlyLockedTitle: 'Friends Only — Confirmation Required',
  friendsOnlyLockedDesc:
    'Profiles, chats, and calls stay hidden until one sends a friend request and the other confirms it.',
  notifFriendRequest: 'sent you a friend request',
  notifFriendAccept: 'confirmed your friend request',
  friendActionErr: 'Could not complete friend request. Please try again.',
  showDismissedSuggestionsBtn: 'Show hidden suggestions',
  hiddenByFriendsFeedTitle: 'Posts stay hidden until you add friends',
  hiddenByFriendsFeedDesc:
    'There are posts and videos saved from other accounts, but only posts from confirmed friends appear here. Open Friends, send Add Friend, and confirm on the other account.',
  liveMapBtn: 'Live Location Map',
  liveMapTitle: 'Live Partner Location Map',
  liveMapSub: 'Real-time opt-in location inside this chat',
  liveMapPrivacyNote:
    'Only this friend in this chat can see your location while enabled. You can stop sharing anytime.',
  liveMapShareBtn: 'Share My Live Location',
  liveMapStartingBtn: 'Getting GPS...',
  liveMapStopBtn: 'Stop Sharing Location',
  liveMapRefreshGpsBtn: 'Update GPS',
  liveMapCenterPartnerBtn: 'Focus Partner',
  liveMapFitBothBtn: 'Fit Both',
  liveMapOpenGoogleMapsBtn: 'Open in Google Maps',
  liveMapDurationLabel: 'Duration',
  liveMapDuration15m: '15 min',
  liveMapDuration60m: '1 hour',
  liveMapDuration180m: '3 hours',
  liveMapPartnerLiveBadge: 'Sharing live location',
  liveMapPartnerSharingBanner: 'is sharing live location · Open Map',
  liveMapYouSharingBanner: 'You are sharing your live location',
  liveMapPartnerWaitingTitle: 'Your chat partner is not sharing yet',
  liveMapPartnerWaitingDesc:
    'Once they open the map in this chat and tap Share My Live Location, their pin will move live here.',
  liveMapYouLabel: 'You',
  liveMapAccuracyLabel: 'Accuracy',
  liveMapDistanceLabel: 'Distance apart',
  liveMapUpdatedLabel: 'Updated',
  liveMapJustNow: 'Just now',
  liveMapExpiresInLabel: 'Ends in',
  liveMapGeoUnsupportedErr: 'Location services are not supported in this browser.',
  liveMapGeoDeniedErr:
    'Location permission was denied. Enable Location access in your browser settings and try again.',
  liveMapGeoUnavailableErr:
    'Could not read GPS signal yet. Ensure Location/GPS is enabled on your device and retry.',
  liveMapMissingKeyErr: 'Google Maps API key is not configured yet.',
  liveMapAuthFailedErr:
    'Could not load the interactive map right now. You can still open the coordinates in Google Maps.',
  liveMapShareStartedToast: 'Live location sharing started in this chat.',
  liveMapShareStoppedToast: 'Live location sharing stopped.',
  navLedger: 'Ledger',
  adminLedgerNavBtn: 'Business Ledger',
};

export function getTranslations(lang: Language): Translations {
  return lang === 'ha' ? HAUSA : ENGLISH;
}
