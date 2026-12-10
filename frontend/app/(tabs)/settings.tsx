
import React, { useEffect, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Linking,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useCameraPermissions } from "expo-camera";

import { useTheme } from "../../contexts/ThemeContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { useAuth } from "../../contexts/AuthContext";
import { Language } from "../../i18n/translations";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";
import {
  isE164PhoneShape,
  requestPhoneLinkCode,
  verifyPhoneLinkCode,
} from "../../services/auth";
import {
  getPhoneCountryForLocale,
  formatPhoneNationalPreview,
  getPhoneDraftForCountrySelection,
  getPhoneInputUpdate,
  getPhoneLinkDestination,
  parsePhoneInput,
  searchPhoneCountries,
  type PhoneCountry,
} from "../../services/phoneCountries";
import { getOtpListenerMessageKey } from "../../services/otpListenerStatus";
import type { OtpListenerRuntimeDiagnostic } from "../../services/otpListenerStatus";
import {
  getWhatsappStatusLabel,
  type WhatsappIntegrationStatus,
} from "../../services/settingsStatus";
import type { OTPFieldProps, OTPStatus } from "react-native-otpkit";

function OtpField(props: OTPFieldProps) {
  const OTPField = (require("react-native-otpkit") as typeof import("react-native-otpkit")).OTPField;
  return <OTPField {...props} />;
}

const settingsCopy = {
  en: {
    accountSecurity: "Account & Security",
    accountOwner: "Account name",
    email: "Email address",
    mobile: "Mobile number",
    emailVerification: "Email verification",
    mobileVerification: "Mobile verification",
    addMobileAction: "Add mobile number",
    changeMobileAction: "Change mobile number",
    phoneNumberHint: "Country code is selected from your device region. Check it or choose another, then enter your local number.",
    phoneNumberPlaceholder: "98765 43210",
    phoneNumberFormatted: "National format",
    phoneNumberImpossible: "The number length does not match this country.",
    phoneNumberInvalid: "This number is not valid for the selected country.",
    countrySearch: "Search country or dial code",
    noCountryMatches: "No countries match your search.",
    closeCountryPicker: "Close country list",
    sendCode: "Send verification code",
    sendingCode: "Sending code...",
    enterSixDigitCode: "Enter the 6-digit code",
    verifyCode: "Verify mobile number",
    verifyingCode: "Verifying...",
    resendCode: "Resend code",
    resendCodeIn: "Resend code in",
    cancelMobileLink: "Cancel",
    otpListening: "Listening for the SMS code...",
    otpConsentRequired: "Waiting for SMS. Android will ask before sharing the code.",
    otpRetrieverFallback: "Retriever could not start; switched to Android SMS consent.",
    otpTimeout: "No code was detected before timeout. Enter it manually.",
    otpDenied: "SMS consent was declined. Enter the code manually.",
    otpUnavailable: "Automatic detection isn't available. Enter the code manually.",
    otpManualEntry: "Enter the code manually if it isn't detected.",
    otpDiagnosticsTitle: "SMS listener check (does not send SMS)",
    otpDiagnosticsAction: "Check listener safely",
    otpDiagnosticsChecking: "Checking listener...",
    otpDiagnosticsAvailability: "Google Play Services",
    otpDiagnosticsHash: "Retriever app hash",
    otpDiagnosticsStart: "Retriever start",
    otpDiagnosticsMessage: "SMS format",
    otpDiagnosticsAvailable: "Available",
    otpDiagnosticsUnavailable: "Unavailable",
    otpDiagnosticsHashGenerated: "Valid 11-character hash generated",
    otpDiagnosticsHashInvalid: "Generated hash has an invalid format",
    otpDiagnosticsHashUnavailable: "Hash unavailable",
    otpDiagnosticsHashError: "Hash generation failed",
    otpDiagnosticsStartListening: "Listener started; waiting",
    otpDiagnosticsStartReceived: "A matching SMS was captured; content hidden",
    otpDiagnosticsStartUnavailable: "Retriever start failed",
    otpDiagnosticsStartTimeout: "Retriever timed out",
    otpDiagnosticsStartNotStarted: "Not started",
    otpDiagnosticsMessageNotObserved: "Not checked (no SMS was sent)",
    otpDiagnosticsMessageUnverified: "Message observed, but app hash could not be checked",
    otpDiagnosticsMessageCompatible: "Compatible: code, app hash, and length checks passed",
    otpDiagnosticsMessageIncompatible: "Incompatible: code, app hash, or message length check failed",
    otpDiagnosticsMessageConsent: "Not applicable to User Consent mode",
    otpDiagnosticsFailed: "The safe listener check could not complete.",
    otpExpired: "The code expired. Request a new code.",
    phoneLinkSuccess: "Mobile number verified and saved.",
    phoneLinkRefreshError: "Mobile number was verified, but account details could not refresh.",
    invalidPhone: "Enter a valid phone number with its country code.",
    verified: "Verified",
    notVerified: "Not verified",
    statusUnavailable: "Status unavailable",
    noMobile: "No mobile number on file",
    security: "Session security",
    sessionSecurityHint: "Signing out asks the server to revoke this session and clears credentials saved on this device.",
    signOut: "Sign out",
    confirmSignOut: "Sign out of this ARTHIQ account on this device?",
    confirmSignOutAction: "Confirm sign out",
    keepSignedIn: "Cancel",
    signingOut: "Signing out...",
    businessProfile: "Business Profile",
    businessName: "Business name",
    businessType: "Business type",
    editBusinessDetails: "Edit Business Details",
    saveBusinessDetails: "Save Business Details",
    businessDetailsSaved: "Business details updated successfully.",
    businessDetailsError: "Unable to update business details.",
    gstin: "GSTIN",
    gstSupplierState: "Supplier GST state code",
    gstSupplierStateHint: "Enter the two-digit state code from your business GST records. Owner-confirmed only; ARTHIQ does not verify registration with the tax authority.",
    saveGstSupplierState: "Save GST state",
    gstSupplierStateSaved: "GST state saved.",
    gstSupplierStateError: "Unable to save GST state.",
    invalidGstSupplierState: "Enter a valid two-digit GST state code.",
    notAdded: "Not added",
    demoPlaceholder: "Demo placeholder",
    owner: "Business owner",
    staff: "Staff account",
    edit: "Edit GSTIN",
    save: "Save GSTIN",
    cancel: "Cancel",
    clear: "Clear GSTIN",
    saving: "Saving...",
    readOnly: "Only the business owner can update GSTIN.",
    saveSuccess: "GSTIN updated successfully.",
    clearSuccess: "GSTIN cleared successfully.",
    error: "Unable to update GSTIN.",
    confirmClear: "Are you sure you want to clear this GSTIN?",
    confirm: "Yes, clear GSTIN",
    keep: "Keep GSTIN",
    invalid: "Please enter a GSTIN value.",
    salesTargets: "Sales Targets",
    salesTargetsDescription: "Set goals for your business. These targets appear on the dashboard.",
    dailyTarget: "Daily target (₹)",
    weeklyTarget: "Weekly target (₹)",
    monthlyTarget: "Monthly target (₹)",
    saveTargets: "Save Sales Targets",
    clearTargets: "Clear Targets",
    targetsSaved: "Sales targets saved successfully.",
    targetsCleared: "Sales targets cleared.",
    targetsError: "Unable to save sales targets.",
    targetsReadOnly: "Only the business owner can change sales targets.",
    targetHint: "Leave a field empty if you do not want to set that target.",
    loadingTargets: "Loading sales targets...",
  },
  hinglish: {
    accountSecurity: "Account & Security",
    accountOwner: "Account name",
    email: "Email address",
    mobile: "Mobile number",
    emailVerification: "Email verification",
    mobileVerification: "Mobile verification",
    addMobileAction: "Mobile number add karo",
    changeMobileAction: "Mobile number change karo",
    phoneNumberHint: "Country code device region se select hua hai. Check karo ya badlo, phir local number enter karo.",
    phoneNumberPlaceholder: "98765 43210",
    phoneNumberFormatted: "National format",
    phoneNumberImpossible: "Number ki length selected country se match nahi karti.",
    phoneNumberInvalid: "Selected country ke liye yeh number valid nahi hai.",
    countrySearch: "Country ya dial code search karo",
    noCountryMatches: "Search se koi country nahi mili.",
    closeCountryPicker: "Country list band karo",
    sendCode: "Verification code bhejo",
    sendingCode: "Code bheja ja raha hai...",
    enterSixDigitCode: "6-digit code enter karo",
    verifyCode: "Mobile number verify karo",
    verifyingCode: "Verify ho raha hai...",
    resendCode: "Code dobara bhejo",
    resendCodeIn: "Code dobara bhejne ke liye",
    cancelMobileLink: "Cancel",
    otpListening: "SMS code ka intezaar ho raha hai...",
    otpConsentRequired: "SMS ka intezaar hai. Code share karne se pehle Android poochega.",
    otpRetrieverFallback: "Retriever start nahi hua; Android SMS consent par switch kiya.",
    otpTimeout: "Timeout tak code detect nahi hua. Manually enter karo.",
    otpDenied: "SMS share karne ki permission nahi di. Code manually enter karo.",
    otpUnavailable: "Automatic detection available nahi. Code manually enter karo.",
    otpManualEntry: "Detect na ho to code manually enter karo.",
    otpDiagnosticsTitle: "SMS listener check (SMS nahi bhejega)",
    otpDiagnosticsAction: "Listener safely check karo",
    otpDiagnosticsChecking: "Listener check ho raha hai...",
    otpDiagnosticsAvailability: "Google Play Services",
    otpDiagnosticsHash: "Retriever app hash",
    otpDiagnosticsStart: "Retriever start",
    otpDiagnosticsMessage: "SMS format",
    otpDiagnosticsAvailable: "Available",
    otpDiagnosticsUnavailable: "Unavailable",
    otpDiagnosticsHashGenerated: "Valid 11-character hash generate hua",
    otpDiagnosticsHashInvalid: "Generated hash ka format invalid hai",
    otpDiagnosticsHashUnavailable: "Hash available nahi",
    otpDiagnosticsHashError: "Hash generate nahi hua",
    otpDiagnosticsStartListening: "Listener start hua; intezaar hai",
    otpDiagnosticsStartReceived: "Matching SMS mila; content hidden hai",
    otpDiagnosticsStartUnavailable: "Retriever start fail hua",
    otpDiagnosticsStartTimeout: "Retriever timeout hua",
    otpDiagnosticsStartNotStarted: "Start nahi hua",
    otpDiagnosticsMessageNotObserved: "Check nahi hua (SMS nahi bheja)",
    otpDiagnosticsMessageUnverified: "Message mila, par app hash check nahi hua",
    otpDiagnosticsMessageCompatible: "Compatible: code, app hash, aur length checks pass",
    otpDiagnosticsMessageIncompatible: "Incompatible: code, app hash, ya message length check fail",
    otpDiagnosticsMessageConsent: "User Consent mode ke liye lagu nahi",
    otpDiagnosticsFailed: "Safe listener check complete nahi ho saka.",
    otpExpired: "Code expire ho gaya. Naya code request karo.",
    phoneLinkSuccess: "Mobile number verify aur save ho gaya.",
    phoneLinkRefreshError: "Mobile verify ho gaya, lekin account details refresh nahi ho saki.",
    invalidPhone: "Country code ke saath valid mobile number enter karo.",
    verified: "Verified",
    notVerified: "Verified nahi hai",
    statusUnavailable: "Status available nahi hai",
    noMobile: "Mobile number account par nahi hai",
    security: "Session security",
    sessionSecurityHint: "Sign out karne par server se session revoke karne ki request aur is device ke saved credentials clear honge.",
    signOut: "Sign out",
    confirmSignOut: "Is device par ARTHIQ account se sign out karna hai?",
    confirmSignOutAction: "Sign out confirm karo",
    keepSignedIn: "Cancel",
    signingOut: "Sign out ho raha hai...",
    businessProfile: "Business Profile",
    businessName: "Business name",
    businessType: "Business type",
    editBusinessDetails: "Business Details Edit Karo",
    saveBusinessDetails: "Business Details Save Karo",
    businessDetailsSaved: "Business details successfully update ho gaye.",
    businessDetailsError: "Business details update nahi ho sake.",
    gstin: "GSTIN",
    gstSupplierState: "Supplier GST state code",
    gstSupplierStateHint: "Business GST records mein diya 2-digit state code enter karo. Ye owner-confirmed hoga; ARTHIQ tax authority se registration verify nahi karta.",
    saveGstSupplierState: "GST state save karo",
    gstSupplierStateSaved: "GST state save ho gaya.",
    gstSupplierStateError: "GST state save nahi ho saka.",
    invalidGstSupplierState: "Valid 2-digit GST state code enter karo.",
    notAdded: "Add nahi kiya",
    demoPlaceholder: "Demo placeholder",
    owner: "Business owner",
    staff: "Staff account",
    edit: "GSTIN Edit Karo",
    save: "GSTIN Save Karo",
    cancel: "Cancel",
    clear: "GSTIN Clear Karo",
    saving: "Save ho raha hai...",
    readOnly: "Sirf business owner GSTIN update kar sakta hai.",
    saveSuccess: "GSTIN successfully update ho gaya.",
    clearSuccess: "GSTIN clear ho gaya.",
    error: "GSTIN update nahi ho saka.",
    confirmClear: "Kya tum GSTIN clear karna chahte ho?",
    confirm: "Haan, GSTIN clear karo",
    keep: "GSTIN rehne do",
    invalid: "GSTIN value enter karo.",
    salesTargets: "Sales Targets",
    salesTargetsDescription: "Business ke daily, weekly aur monthly goals set karo. Ye dashboard par dikhenge.",
    dailyTarget: "Daily target (₹)",
    weeklyTarget: "Weekly target (₹)",
    monthlyTarget: "Monthly target (₹)",
    saveTargets: "Sales Targets Save Karo",
    clearTargets: "Targets Clear Karo",
    targetsSaved: "Sales targets successfully save ho gaye.",
    targetsCleared: "Sales targets clear ho gaye.",
    targetsError: "Sales targets save nahi ho sake.",
    targetsReadOnly: "Sirf business owner sales targets change kar sakta hai.",
    targetHint: "Jis target ko set nahi karna, us field ko empty chhod do.",
    loadingTargets: "Sales targets load ho rahe hain...",
  },
  hi: {
    accountSecurity: "अकाउंट और सुरक्षा",
    accountOwner: "अकाउंट नाम",
    email: "ईमेल पता",
    mobile: "मोबाइल नंबर",
    emailVerification: "ईमेल सत्यापन",
    mobileVerification: "मोबाइल सत्यापन",
    addMobileAction: "मोबाइल नंबर जोड़ें",
    changeMobileAction: "मोबाइल नंबर बदलें",
    phoneNumberHint: "देश कोड डिवाइस क्षेत्र से चुना गया है। इसे जांचें या बदलें, फिर स्थानीय नंबर दर्ज करें।",
    phoneNumberPlaceholder: "98765 43210",
    phoneNumberFormatted: "राष्ट्रीय प्रारूप",
    phoneNumberImpossible: "नंबर की लंबाई चुने हुए देश से मेल नहीं खाती।",
    phoneNumberInvalid: "यह नंबर चुने हुए देश के लिए मान्य नहीं है।",
    countrySearch: "देश या डायल कोड खोजें",
    noCountryMatches: "आपकी खोज से कोई देश नहीं मिला।",
    closeCountryPicker: "देशों की सूची बंद करें",
    sendCode: "सत्यापन कोड भेजें",
    sendingCode: "कोड भेजा जा रहा है...",
    enterSixDigitCode: "6 अंकों का कोड दर्ज करें",
    verifyCode: "मोबाइल नंबर सत्यापित करें",
    verifyingCode: "सत्यापन हो रहा है...",
    resendCode: "कोड फिर से भेजें",
    resendCodeIn: "कोड फिर से भेजने के लिए",
    cancelMobileLink: "रद्द करें",
    otpListening: "SMS कोड का इंतज़ार हो रहा है...",
    otpConsentRequired: "SMS का इंतज़ार है। कोड साझा करने से पहले Android पूछेगा।",
    otpRetrieverFallback: "Retriever शुरू नहीं हुआ; Android SMS consent पर स्विच किया।",
    otpTimeout: "समय समाप्त होने तक कोड नहीं मिला। इसे स्वयं दर्ज करें।",
    otpDenied: "SMS साझा करने की अनुमति नहीं दी गई। कोड स्वयं दर्ज करें।",
    otpUnavailable: "स्वचालित पहचान उपलब्ध नहीं। कोड स्वयं दर्ज करें।",
    otpManualEntry: "पहचान न होने पर कोड स्वयं दर्ज करें।",
    otpDiagnosticsTitle: "SMS listener जांच (SMS नहीं भेजेगा)",
    otpDiagnosticsAction: "Listener सुरक्षित रूप से जांचें",
    otpDiagnosticsChecking: "Listener की जांच हो रही है...",
    otpDiagnosticsAvailability: "Google Play Services",
    otpDiagnosticsHash: "Retriever app hash",
    otpDiagnosticsStart: "Retriever start",
    otpDiagnosticsMessage: "SMS प्रारूप",
    otpDiagnosticsAvailable: "उपलब्ध",
    otpDiagnosticsUnavailable: "उपलब्ध नहीं",
    otpDiagnosticsHashGenerated: "मान्य 11-वर्ण hash बना",
    otpDiagnosticsHashInvalid: "बने हुए hash का प्रारूप अमान्य है",
    otpDiagnosticsHashUnavailable: "Hash उपलब्ध नहीं",
    otpDiagnosticsHashError: "Hash नहीं बन सका",
    otpDiagnosticsStartListening: "Listener शुरू; प्रतीक्षा में",
    otpDiagnosticsStartReceived: "Matching SMS मिला; content छिपा है",
    otpDiagnosticsStartUnavailable: "Retriever शुरू नहीं हुआ",
    otpDiagnosticsStartTimeout: "Retriever का समय समाप्त",
    otpDiagnosticsStartNotStarted: "शुरू नहीं हुआ",
    otpDiagnosticsMessageNotObserved: "जांच नहीं हुई (SMS नहीं भेजा)",
    otpDiagnosticsMessageUnverified: "Message मिला, पर app hash जांच नहीं सका",
    otpDiagnosticsMessageCompatible: "Compatible: code, app hash और length जांच सफल",
    otpDiagnosticsMessageIncompatible: "Incompatible: code, app hash या message length जांच विफल",
    otpDiagnosticsMessageConsent: "User Consent mode में लागू नहीं",
    otpDiagnosticsFailed: "सुरक्षित listener जांच पूरी नहीं हो सकी।",
    otpExpired: "कोड की समय-सीमा समाप्त। नया कोड मांगें।",
    phoneLinkSuccess: "मोबाइल नंबर सत्यापित और सेव हो गया।",
    phoneLinkRefreshError: "मोबाइल सत्यापित हुआ, लेकिन अकाउंट विवरण रीफ़्रेश नहीं हो सके।",
    invalidPhone: "देश कोड सहित मान्य मोबाइल नंबर दर्ज करें।",
    verified: "सत्यापित",
    notVerified: "सत्यापित नहीं",
    statusUnavailable: "स्थिति उपलब्ध नहीं",
    noMobile: "अकाउंट पर मोबाइल नंबर नहीं है",
    security: "सेशन सुरक्षा",
    sessionSecurityHint: "साइन आउट करने पर सर्वर से इस सेशन को रद्द करने का अनुरोध होगा और इस डिवाइस के सेव credentials हटेंगे।",
    signOut: "साइन आउट",
    confirmSignOut: "क्या इस डिवाइस पर ARTHIQ अकाउंट से साइन आउट करना है?",
    confirmSignOutAction: "साइन आउट की पुष्टि करें",
    keepSignedIn: "रद्द करें",
    signingOut: "साइन आउट हो रहा है...",
    businessProfile: "व्यवसाय प्रोफ़ाइल",
    businessName: "व्यवसाय का नाम",
    businessType: "व्यवसाय का प्रकार",
    editBusinessDetails: "व्यवसाय विवरण संपादित करें",
    saveBusinessDetails: "व्यवसाय विवरण सेव करें",
    businessDetailsSaved: "व्यवसाय विवरण सफलतापूर्वक अपडेट हुए।",
    businessDetailsError: "व्यवसाय विवरण अपडेट नहीं हो सके।",
    gstin: "GSTIN",
    gstSupplierState: "Supplier GST राज्य कोड",
    gstSupplierStateHint: "अपने व्यवसाय के GST रिकॉर्ड में दिया गया दो अंकों का राज्य कोड दर्ज करें। यह केवल मालिक द्वारा पुष्टि किया जाएगा; ARTHIQ कर प्राधिकरण से पंजीकरण सत्यापित नहीं करता।",
    saveGstSupplierState: "GST राज्य सेव करें",
    gstSupplierStateSaved: "GST राज्य सेव हुआ।",
    gstSupplierStateError: "GST राज्य सेव नहीं हो सका।",
    invalidGstSupplierState: "मान्य दो अंकों का GST राज्य कोड दर्ज करें।",
    notAdded: "दर्ज नहीं है",
    demoPlaceholder: "डेमो प्लेसहोल्डर",
    owner: "व्यवसाय मालिक",
    staff: "स्टाफ अकाउंट",
    edit: "GSTIN संपादित करें",
    save: "GSTIN सेव करें",
    cancel: "रद्द करें",
    clear: "GSTIN हटाएं",
    saving: "सेव हो रहा है...",
    readOnly: "केवल व्यवसाय मालिक GSTIN अपडेट कर सकता है।",
    saveSuccess: "GSTIN सफलतापूर्वक अपडेट हुआ।",
    clearSuccess: "GSTIN हटा दिया गया।",
    error: "GSTIN अपडेट नहीं हो सका।",
    confirmClear: "क्या आप GSTIN हटाना चाहते हैं?",
    confirm: "हां, हटाएं",
    keep: "रहने दें",
    invalid: "कृपया GSTIN दर्ज करें।",
    salesTargets: "बिक्री लक्ष्य",
    salesTargetsDescription: "अपने व्यवसाय के दैनिक, साप्ताहिक और मासिक लक्ष्य तय करें।",
    dailyTarget: "दैनिक लक्ष्य (₹)",
    weeklyTarget: "साप्ताहिक लक्ष्य (₹)",
    monthlyTarget: "मासिक लक्ष्य (₹)",
    saveTargets: "बिक्री लक्ष्य सेव करें",
    clearTargets: "लक्ष्य हटाएं",
    targetsSaved: "बिक्री लक्ष्य सफलतापूर्वक सेव हुए।",
    targetsCleared: "बिक्री लक्ष्य हटा दिए गए।",
    targetsError: "बिक्री लक्ष्य सेव नहीं हो सके।",
    targetsReadOnly: "केवल व्यवसाय मालिक बिक्री लक्ष्य बदल सकता है।",
    targetHint: "जिस लक्ष्य को तय नहीं करना है, उसे खाली छोड़ दें।",
    loadingTargets: "बिक्री लक्ष्य लोड हो रहे हैं...",
  },
};

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, preference, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const {
    user,
    refreshUser,
    logout,
    prepareOtpListener,
    diagnoseOtpListener,
    stopOtpListener,
    otpCode,
    otpListenerMode,
    otpListenerStatus,
    otpListenerFallbackUsed,
  } = useAuth();
  const scrollViewRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const focusedInputTarget = React.useRef<number | null>(null);
  const phoneInputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [phoneLinkStage, setPhoneLinkStage] = useState<"closed" | "phone" | "code">("closed");
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(() =>
    getPhoneCountryForLocale(Intl.DateTimeFormat().resolvedOptions().locale),
  );
  const [phoneCountryPickerOpen, setPhoneCountryPickerOpen] = useState(false);
  const [phoneCountrySearch, setPhoneCountrySearch] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [otpRuntimeDiagnostic, setOtpRuntimeDiagnostic] = useState<OtpListenerRuntimeDiagnostic | null>(null);
  const [otpDiagnosticBusy, setOtpDiagnosticBusy] = useState(false);
  const [otpDiagnosticError, setOtpDiagnosticError] = useState(false);
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneVerificationId, setPhoneVerificationId] = useState<string | null>(null);
  const [phoneVerificationDestination, setPhoneVerificationDestination] = useState<string | null>(null);
  const [phoneResendDeadline, setPhoneResendDeadline] = useState<number | null>(null);
  const [phoneCodeExpiresAt, setPhoneCodeExpiresAt] = useState<number | null>(null);
  const [phoneClock, setPhoneClock] = useState(Date.now());
  const [phoneOtpExpired, setPhoneOtpExpired] = useState(false);
  const [phoneLinkBusy, setPhoneLinkBusy] = useState(false);
  const [phoneRequesting, setPhoneRequesting] = useState(false);
  const [phoneLinkFeedback, setPhoneLinkFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const phoneLinkBusyRef = React.useRef(false);
  const lastDetectedPhoneCode = React.useRef<string | null>(null);
  const stopOtpListenerRef = React.useRef(stopOtpListener);
  React.useEffect(() => {
    stopOtpListenerRef.current = stopOtpListener;
  }, [stopOtpListener]);
  useFocusEffect(React.useCallback(
    () => () => stopOtpListenerRef.current(),
    [],
  ));

  const bringFocusedInputAboveKeyboard = () => {
    if (Platform.OS !== "android" || focusedInputTarget.current === null) return;
    scrollViewRef.current?.getScrollResponder().scrollResponderScrollNativeHandleToKeyboard(
      focusedInputTarget.current,
      48,
      true,
    );
  };

  const handleInputFocus = (target: number) => {
    focusedInputTarget.current = target;
    if (Platform.OS === "android") {
      // Run once after focus and again after Android reports the keyboard open;
      // the latter accounts for resize timing differences across keyboards.
      setTimeout(bringFocusedInputAboveKeyboard, 150);
    }
  };

  useEffect(() => {
    const keyboardSubscription = Keyboard.addListener(
      "keyboardDidShow",
      bringFocusedInputAboveKeyboard,
    );
    return () => keyboardSubscription.remove();
  }, []);

  const text =
    settingsCopy[language as keyof typeof settingsCopy] ||
    settingsCopy.en;
  React.useEffect(() => {
    if (
      Platform.OS === "android"
      && UIManager.setLayoutAnimationEnabledExperimental
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);
  const toggleAccordion = (
    getter: boolean,
    setter: React.Dispatch<React.SetStateAction<boolean>>,
  ) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setter(!getter);
  };
  const filteredPhoneCountries = useMemo(
    () => searchPhoneCountries(phoneCountrySearch),
    [phoneCountrySearch],
  );
  const phoneResendSeconds = phoneResendDeadline
    ? Math.max(0, Math.ceil((phoneResendDeadline - phoneClock) / 1000))
    : 0;
  const phoneDestination = getPhoneLinkDestination(phoneCountry, phoneDraft);
  const phoneInputValid = isE164PhoneShape(phoneDestination);
  const parsedPhoneInput = parsePhoneInput(phoneDraft, phoneCountry);
  const formattedPhonePreview = formatPhoneNationalPreview(phoneCountry, phoneDraft);
  const phoneValidationMessage = phoneDraft.trim()
    ? parsedPhoneInput?.isPossible === false
      ? text.phoneNumberImpossible
      : parsedPhoneInput?.isPossible && !parsedPhoneInput.isValid
        ? text.phoneNumberInvalid
        : null
    : null;
  const phoneOtpStatus: OTPStatus = phoneLinkBusy
    ? "verifying"
    : phoneLinkFeedback?.type === "error"
      ? "error"
      : "idle";

  const businesses = user?.businesses ?? [];
  const verificationStatus = (value: boolean | null | undefined) =>
    value === true ? text.verified : value === false ? text.notVerified : text.statusUnavailable;
  const confirmLogout = async () => {
    setLoggingOut(true);
    await logout();
    router.replace("/(auth)/login");
  };
  const cancelPhoneLink = () => {
    stopOtpListener();
    setPhoneLinkStage("closed");
    setPhoneDraft("");
    setPhoneCode("");
    setPhoneVerificationId(null);
    setPhoneVerificationDestination(null);
    setPhoneResendDeadline(null);
    setPhoneCodeExpiresAt(null);
    setPhoneOtpExpired(false);
    lastDetectedPhoneCode.current = null;
  };
  const handlePhoneInputChange = (value: string) => {
    const update = getPhoneInputUpdate(value, phoneCountry);
    setPhoneDraft(update.draft);
    if (update.country) setPhoneCountry(update.country);
    setPhoneLinkFeedback(null);
  };
  const selectPhoneCountry = (country: PhoneCountry) => {
    setPhoneDraft(getPhoneDraftForCountrySelection(phoneDraft, phoneCountry));
    setPhoneCountry(country);
    setPhoneCountryPickerOpen(false);
    setPhoneCountrySearch("");
    setPhoneLinkFeedback(null);
    setTimeout(() => phoneInputRef.current?.focus(), 100);
  };
  const runOtpListenerDiagnostics = async () => {
    if (otpDiagnosticBusy) return;
    setOtpDiagnosticBusy(true);
    setOtpDiagnosticError(false);
    try {
      setOtpRuntimeDiagnostic(await diagnoseOtpListener());
    } catch {
      setOtpDiagnosticError(true);
    } finally {
      setOtpDiagnosticBusy(false);
    }
  };
  const otpListenerMessageKey = getOtpListenerMessageKey(
    otpListenerStatus,
    otpListenerMode,
    Boolean(otpCode),
  );
  const otpListenerMessage = otpListenerMessageKey
    ? {
      listening: text.otpListening,
      consentRequired: text.otpConsentRequired,
      timeout: text.otpTimeout,
      denied: text.otpDenied,
      unavailable: text.otpUnavailable,
      manualEntry: text.otpManualEntry,
    }[otpListenerMessageKey]
    : null;
  const diagnosticHashText = otpRuntimeDiagnostic
    ? {
      generated: text.otpDiagnosticsHashGenerated,
      invalid: text.otpDiagnosticsHashInvalid,
      unavailable: text.otpDiagnosticsHashUnavailable,
      error: text.otpDiagnosticsHashError,
    }[otpRuntimeDiagnostic.appHash.status]
    : null;
  const diagnosticStartText = otpRuntimeDiagnostic
    ? otpRuntimeDiagnostic.retrieverStartStatus === "listening"
      ? text.otpDiagnosticsStartListening
      : otpRuntimeDiagnostic.retrieverStartStatus === "received"
        ? text.otpDiagnosticsStartReceived
        : otpRuntimeDiagnostic.retrieverStartStatus === "unavailable"
          ? text.otpDiagnosticsStartUnavailable
          : otpRuntimeDiagnostic.retrieverStartStatus === "timeout"
            ? text.otpDiagnosticsStartTimeout
            : text.otpDiagnosticsStartNotStarted
    : null;
  const diagnosticMessageText = otpRuntimeDiagnostic
    ? {
      "not-observed": text.otpDiagnosticsMessageNotObserved,
      unverified: text.otpDiagnosticsMessageUnverified,
      compatible: text.otpDiagnosticsMessageCompatible,
      incompatible: text.otpDiagnosticsMessageIncompatible,
    }[otpRuntimeDiagnostic.messageCompatibility.status]
    : null;
  const requestPhoneCode = async () => {
    if (!phoneInputValid) {
      setPhoneLinkFeedback({ type: "error", message: text.invalidPhone });
      return;
    }
    if (phoneLinkBusyRef.current) return;
    phoneLinkBusyRef.current = true;
    setPhoneLinkBusy(true);
    setPhoneRequesting(true);
    setPhoneLinkFeedback(null);
    try {
      const appHash = await prepareOtpListener("sms");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Your session expired. Sign in again to link a mobile number.");
      const result = await requestPhoneLinkCode(phoneDestination, appHash ?? undefined, token);
      if (result.delivery_status !== "provider_accepted") {
        throw new Error(result.message || "The SMS provider did not accept the request.");
      }
      const now = Date.now();
      setPhoneVerificationId(result.verification_id);
      setPhoneVerificationDestination(phoneDestination);
      setPhoneResendDeadline(now + result.resend_after * 1000);
      setPhoneCodeExpiresAt(now + result.expires_in * 1000);
      setPhoneCode("");
      setPhoneOtpExpired(false);
      lastDetectedPhoneCode.current = null;
      setPhoneClock(now);
      setPhoneLinkStage("code");
    } catch (error) {
      stopOtpListener();
      setPhoneLinkFeedback({
        type: "error",
        message: error instanceof Error ? error.message : text.invalidPhone,
      });
    } finally {
      phoneLinkBusyRef.current = false;
      setPhoneLinkBusy(false);
      setPhoneRequesting(false);
    }
  };
  const submitPhoneCode = React.useCallback(async (candidate = phoneCode) => {
    const code = candidate.replace(/\D/g, "").slice(0, 6);
    if (
      phoneLinkBusyRef.current
      || phoneLinkStage !== "code"
      || !phoneVerificationId
      || !phoneVerificationDestination
      || phoneOtpExpired
      || code.length !== 6
    ) return;
    phoneLinkBusyRef.current = true;
    setPhoneLinkBusy(true);
    setPhoneLinkFeedback(null);
    Keyboard.dismiss();
    try {
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Your session expired. Sign in again to verify this mobile number.");
      const result = await verifyPhoneLinkCode({
        verificationId: phoneVerificationId,
        phone: phoneVerificationDestination,
        code,
      }, token);
      if (!result.verified || !result.phone_verified) {
        throw new Error("The server did not confirm mobile verification.");
      }
      stopOtpListener();
      setPhoneLinkStage("closed");
      setPhoneCode("");
      setPhoneVerificationId(null);
      setPhoneVerificationDestination(null);
      setPhoneResendDeadline(null);
      setPhoneCodeExpiresAt(null);
      setPhoneOtpExpired(false);
      setPhoneDraft("");
      lastDetectedPhoneCode.current = null;
      setPhoneLinkFeedback({ type: "success", message: text.phoneLinkSuccess });
      try {
        await refreshUser();
      } catch {
        setPhoneLinkFeedback({ type: "error", message: text.phoneLinkRefreshError });
      }
    } catch (error) {
      setPhoneLinkFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "The code could not be verified.",
      });
      lastDetectedPhoneCode.current = null;
    } finally {
      phoneLinkBusyRef.current = false;
      setPhoneLinkBusy(false);
    }
  }, [
    phoneCode,
    phoneLinkStage,
    phoneOtpExpired,
    phoneVerificationId,
    phoneVerificationDestination,
    refreshUser,
    stopOtpListener,
    text.phoneLinkRefreshError,
    text.phoneLinkSuccess,
  ]);
  React.useEffect(() => {
    if (phoneLinkStage !== "code" || !otpCode || otpCode.length !== 6) return;
    setPhoneCode(otpCode);
    if (lastDetectedPhoneCode.current === otpCode) return;
    lastDetectedPhoneCode.current = otpCode;
    void submitPhoneCode(otpCode);
  }, [otpCode, phoneLinkStage, submitPhoneCode]);
  React.useEffect(() => {
    if (phoneLinkStage !== "code") return;
    const timer = setInterval(() => setPhoneClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phoneLinkStage]);
  React.useEffect(() => {
    if (
      phoneLinkStage === "code"
      && phoneCodeExpiresAt
      && phoneClock >= phoneCodeExpiresAt
      && !phoneOtpExpired
    ) {
      setPhoneOtpExpired(true);
      stopOtpListener();
      setPhoneLinkFeedback({ type: "error", message: text.otpExpired });
    }
  }, [phoneCodeExpiresAt, phoneClock, phoneLinkStage, phoneOtpExpired, stopOtpListener, text.otpExpired]);
  const [selectedBusinessIndex, setSelectedBusinessIndex] = useState(0);
  const business = businesses[selectedBusinessIndex];
  const businessId = business?.business_id;
  type InvoiceProfile = { address: string; phone: string; email: string; invoice_prefix: string; payment_instructions: string; upi_payee_name: string; upi_id: string; upi_qr_data_uri: string; logo_data_uri: string; authorized_signatory_name: string; signature_data_uri: string };
  const blankInvoiceProfile: InvoiceProfile = { address: "", phone: "", email: "", invoice_prefix: "INV", payment_instructions: "", upi_payee_name: "", upi_id: "", upi_qr_data_uri: "", logo_data_uri: "", authorized_signatory_name: "", signature_data_uri: "" };
  const [invoiceProfile, setInvoiceProfile] = useState<InvoiceProfile>(blankInvoiceProfile);
  const [invoiceProfileSaving, setInvoiceProfileSaving] = useState(false);
  const [invoiceProfileFeedback, setInvoiceProfileFeedback] = useState("");

  const isOwner = business?.role?.toLowerCase() === "owner";
  const currentGstin = business?.gstin ?? "";
  const currentGstSupplierStateCode = business?.gst_supplier_state_code ?? "";

  const [isEditing, setIsEditing] = useState(false);
  const [gstinDraft, setGstinDraft] = useState(currentGstin);
  const [gstSupplierStateDraft, setGstSupplierStateDraft] = useState(currentGstSupplierStateCode);
  const [isSavingGstSupplierState, setIsSavingGstSupplierState] = useState(false);
  const [gstSupplierStateFeedback, setGstSupplierStateFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isEditingBusinessDetails, setIsEditingBusinessDetails] = useState(false);
  const [businessNameDraft, setBusinessNameDraft] = useState(business?.business_name ?? "");
  const [businessTypeDraft, setBusinessTypeDraft] = useState(business?.business_type ?? "");
  const [isSavingBusinessDetails, setIsSavingBusinessDetails] = useState(false);
  const [businessDetailsFeedback, setBusinessDetailsFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [targetsDraft, setTargetsDraft] = useState({
    daily: "",
    weekly: "",
    monthly: "",
  });
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [targetsSaving, setTargetsSaving] = useState(false);
  const [targetsFeedback, setTargetsFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [languageExpanded, setLanguageExpanded] = useState(false);
  const [posExpanded, setPosExpanded] = useState(false);
  const [automationExpanded, setAutomationExpanded] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsappIntegrationStatus>("loading");

  useEffect(() => {
    if (!isEditing) {
      setGstinDraft(currentGstin);
    }
  }, [currentGstin, isEditing]);

  useEffect(() => {
    setGstSupplierStateDraft(currentGstSupplierStateCode);
  }, [currentGstSupplierStateCode]);

  useEffect(() => {
    if (!isEditingBusinessDetails) {
      setBusinessNameDraft(business?.business_name ?? "");
      setBusinessTypeDraft(business?.business_type ?? "");
    }
  }, [business?.business_name, business?.business_type, isEditingBusinessDetails]);

  useEffect(() => {
    let mounted = true;

    const loadSalesTargets = async () => {
      if (!businessId) return;

      try {
        setTargetsLoading(true);
        const token = await getStoredAccessToken();
        if (!token) throw new Error("Authentication session not found.");

        const response = await apiRequest<{
          sales_targets?: {
            daily?: number | null;
            weekly?: number | null;
            monthly?: number | null;
          } | null;
        }>(
          `/api/businesses/${businessId}`,
          { method: "GET" },
          token
        );
        const targets = response?.sales_targets ?? null;

        if (mounted) {
          setTargetsDraft({
            daily: targets?.daily != null ? String(targets.daily) : "",
            weekly: targets?.weekly != null ? String(targets.weekly) : "",
            monthly: targets?.monthly != null ? String(targets.monthly) : "",
          });
        }
      } catch (error) {
        if (mounted) {
          setTargetsFeedback({
            type: "error",
            message: error instanceof Error ? error.message : text.targetsError,
          });
        }
      } finally {
        if (mounted) setTargetsLoading(false);
      }
    };

    loadSalesTargets();
    return () => { mounted = false; };
  }, [businessId]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      if (!businessId) return;
      try {
        const token = await getStoredAccessToken();
        if (!token) return;
        const response = await apiRequest<{ invoice_profile?: Partial<InvoiceProfile> }>(`/api/businesses/${businessId}`, {}, token);
        if (mounted) setInvoiceProfile({ ...blankInvoiceProfile, ...(response.invoice_profile ?? {}) });
      } catch {
        if (mounted) setInvoiceProfileFeedback("Invoice profile could not be loaded.");
      }
    })();
    return () => { mounted = false; };
  }, [businessId]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const response = await apiRequest<{ status?: "not_connected" | "configured_not_verified" }>(
          "/api/sales/whatsapp-integration-status",
        );
        if (mounted) {
          setWhatsappStatus(response.status ?? "not_connected");
        }
      } catch {
        if (mounted) setWhatsappStatus("unavailable");
      }
    })();
    return () => { mounted = false; };
  }, []);

  const pickInvoiceImage = async (key: "upi_qr_data_uri" | "logo_data_uri" | "signature_data_uri") => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg", "image/webp"], copyToCacheDirectory: true, multiple: false });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      const mime = asset.mimeType;
      if (!mime || !["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new Error("Choose a PNG, JPEG or WebP image.");
      if (asset.size && asset.size > (key === "signature_data_uri" ? 150_000 : 375_000)) throw new Error("Image is too large for the invoice profile.");
      const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      setInvoiceProfile((current) => ({ ...current, [key]: `data:${mime};base64,${base64}` }));
      setInvoiceProfileFeedback("Image selected. Save invoice profile to apply it to future invoices.");
    } catch (pickError) {
      setInvoiceProfileFeedback(pickError instanceof Error ? pickError.message : "Image could not be selected.");
    }
  };

  const saveInvoiceProfile = async () => {
    if (!businessId || !isOwner) return;
    try {
      setInvoiceProfileSaving(true);
      setInvoiceProfileFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Authentication session not found.");
      await apiRequest(`/api/businesses/${businessId}`, { method: "PATCH", body: JSON.stringify({ invoice_profile: Object.fromEntries(Object.entries(invoiceProfile).map(([key, value]) => [key, value.trim() || null])) }) }, token);
      setInvoiceProfileFeedback("Invoice profile saved. It will apply to invoices issued from now on.");
      await refreshUser();
    } catch (profileError) {
      setInvoiceProfileFeedback(profileError instanceof Error ? profileError.message : "Invoice profile could not be saved.");
    } finally {
      setInvoiceProfileSaving(false);
    }
  };

  const saveSalesTargets = async (clear = false) => {
    if (!businessId || !isOwner) return;

    const parseTarget = (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) return NaN;
      return parsed;
    };

    const daily = clear ? null : parseTarget(targetsDraft.daily);
    const weekly = clear ? null : parseTarget(targetsDraft.weekly);
    const monthly = clear ? null : parseTarget(targetsDraft.monthly);

    if ([daily, weekly, monthly].some((value) => typeof value === "number" && !Number.isFinite(value))) {
      setTargetsFeedback({ type: "error", message: "Enter valid non-negative target amounts." });
      return;
    }

    if (!clear && daily === null && weekly === null && monthly === null) {
      setTargetsFeedback({ type: "error", message: "Set at least one target or use Clear Targets." });
      return;
    }

    try {
      setTargetsSaving(true);
      setTargetsFeedback(null);
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Authentication session not found.");

      await apiRequest(
        `/api/businesses/${businessId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            sales_targets: clear ? null : { daily, weekly, monthly },
          }),
        },
        token
      );

      if (clear) setTargetsDraft({ daily: "", weekly: "", monthly: "" });
      await refreshUser();
      setTargetsFeedback({
        type: "success",
        message: clear ? text.targetsCleared : text.targetsSaved,
      });
    } catch (error) {
      setTargetsFeedback({
        type: "error",
        message: error instanceof Error ? error.message : text.targetsError,
      });
    } finally {
      setTargetsSaving(false);
    }
  };

  const languages: { value: Language; label: string }[] = [
    { value: "en", label: "English" },
    { value: "hinglish", label: "Hinglish" },
    { value: "hi", label: "हिंदी" },
  ];

  const saveBusinessDetails = async () => {
    if (!businessId || !isOwner) return;

    const businessName = businessNameDraft.trim();
    const businessType = businessTypeDraft.trim();

    if (businessName.length < 2 || businessType.length < 2) {
      setBusinessDetailsFeedback({
        type: "error",
        message: "Business name and type must contain at least 2 characters.",
      });
      return;
    }

    try {
      setIsSavingBusinessDetails(true);
      setBusinessDetailsFeedback(null);

      const token = await getStoredAccessToken();
      if (!token) throw new Error("Authentication session not found.");

      await apiRequest(
        `/api/businesses/${businessId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            business_name: businessName,
            business_type: businessType,
          }),
        },
        token
      );

      await refreshUser();
      setIsEditingBusinessDetails(false);
      setBusinessDetailsFeedback({
        type: "success",
        message: text.businessDetailsSaved,
      });
    } catch (error) {
      setBusinessDetailsFeedback({
        type: "error",
        message: error instanceof Error
          ? error.message
          : text.businessDetailsError,
      });
    } finally {
      setIsSavingBusinessDetails(false);
    }
  };

  const cancelBusinessDetailsEdit = () => {
    setBusinessNameDraft(business?.business_name ?? "");
    setBusinessTypeDraft(business?.business_type ?? "");
    setIsEditingBusinessDetails(false);
    setBusinessDetailsFeedback(null);
  };

  const updateGstin = async (value: string | null) => {
    if (!businessId || !isOwner) {
      setFeedback({
        type: "error",
        message: text.error,
      });
      return;
    }

    try {
      setIsSaving(true);
      setFeedback(null);
      setConfirmingClear(false);

      const token = await getStoredAccessToken();

      if (!token) {
        throw new Error("Authentication session not found.");
      }

      await apiRequest(
        `/api/businesses/${businessId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ gstin: value }),
        },
        token
      );

      await refreshUser();

      setIsEditing(false);
      setGstinDraft(value ?? "");

      setFeedback({
        type: "success",
        message: value === null
          ? text.clearSuccess
          : text.saveSuccess,
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error ? error.message : text.error,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const saveGstSupplierState = async () => {
    if (!businessId || !isOwner) return;
    const value = gstSupplierStateDraft.trim();
    if (value && !/^(0[1-9]|[12][0-9]|3[0-8]|97)$/.test(value)) {
      setGstSupplierStateFeedback({ type: "error", message: text.invalidGstSupplierState });
      return;
    }
    try {
      setIsSavingGstSupplierState(true);
      setGstSupplierStateFeedback(null);
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Authentication session not found.");
      await apiRequest(
        `/api/businesses/${businessId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            gst_supplier_state_code: value || null,
            gst_supplier_state_confirmed: Boolean(value),
          }),
        },
        token
      );
      await refreshUser();
      setGstSupplierStateFeedback({ type: "success", message: text.gstSupplierStateSaved });
    } catch (error) {
      setGstSupplierStateFeedback({
        type: "error",
        message: error instanceof Error ? error.message : text.gstSupplierStateError,
      });
    } finally {
      setIsSavingGstSupplierState(false);
    }
  };

  const handleSave = async () => {
    const value = gstinDraft.trim();

    if (!value) {
      setFeedback({
        type: "error",
        message: text.invalid,
      });
      return;
    }

    await updateGstin(value);
  };

  const handleCancel = () => {
    setGstinDraft(currentGstin);
    setIsEditing(false);
    setConfirmingClear(false);
    setFeedback(null);
  };

  const handleClear = () => {
    setFeedback(null);
    setConfirmingClear(true);
  };

  const isDemoGstin =
    currentGstin === "DEMO-GSTIN-NOT-REGISTERED";

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor: colors.background },
      ]}
    >
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={[styles.heading, { color: colors.text }]}>
          {t("settings")}
        </Text>

        <Text
          style={[
            styles.description,
            { color: colors.textSecondary },
          ]}
        >
          {t("settingsDescription")}
        </Text>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 18 }]}>
            {text.accountSecurity}
          </Text>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{text.accountOwner}</Text>
          <Text style={[styles.fieldValue, { color: colors.text }]}>{user?.owner_name || "—"}</Text>
          <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{text.email}</Text>
          <Text style={[styles.fieldValue, { color: colors.text }]}>{user?.email || "—"}</Text>
          <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{text.mobile}</Text>
          <Text style={[styles.fieldValue, { color: colors.text }]}>{user?.phone_masked || text.noMobile}</Text>
          <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{text.emailVerification}</Text>
          <Text
            accessibilityLabel={`${text.emailVerification}: ${verificationStatus(user?.email_verified)}`}
            style={[styles.fieldValue, { color: colors.text }]}
          >
            {verificationStatus(user?.email_verified)}
          </Text>
          <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{text.mobileVerification}</Text>
          <Text
            accessibilityLabel={`${text.mobileVerification}: ${verificationStatus(user?.phone_verified)}`}
            style={[styles.fieldValue, { color: colors.text }]}
          >
            {verificationStatus(user?.phone_verified)}
          </Text>
          {phoneLinkStage === "closed" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={user?.phone_verified ? text.changeMobileAction : text.addMobileAction}
              onPress={() => {
                setPhoneLinkFeedback(null);
                setPhoneDraft("");
                setPhoneLinkStage("phone");
              }}
              style={[styles.primaryButton, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.primaryButtonText}>
                {user?.phone_verified ? text.changeMobileAction : text.addMobileAction}
              </Text>
            </Pressable>
          ) : null}
          {__DEV__ && Platform.OS === "android" ? (
            <View
              style={[
                styles.otpDiagnosticBox,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.phoneCountryTitle, { color: colors.text }]}>
                {text.otpDiagnosticsTitle}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: otpDiagnosticBusy }}
                onPress={() => void runOtpListenerDiagnostics()}
                disabled={otpDiagnosticBusy}
                style={[
                  styles.secondaryButton,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  otpDiagnosticBusy && styles.disabledButton,
                ]}
              >
                {otpDiagnosticBusy ? (
                  <View style={styles.buttonLoading}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                      {text.otpDiagnosticsChecking}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>
                    {text.otpDiagnosticsAction}
                  </Text>
                )}
              </Pressable>
              {otpDiagnosticError ? (
                <Text accessibilityRole="alert" style={[styles.otpDiagnosticValue, { color: colors.danger }]}>
                  {text.otpDiagnosticsFailed}
                </Text>
              ) : null}
              {otpRuntimeDiagnostic ? (
                <View accessibilityLiveRegion="polite">
                  <Text style={[styles.otpDiagnosticValue, { color: colors.text }]}>
                    {text.otpDiagnosticsAvailability}: {otpRuntimeDiagnostic.availability === "available"
                      ? text.otpDiagnosticsAvailable
                      : text.otpDiagnosticsUnavailable}
                  </Text>
                  <Text style={[styles.otpDiagnosticValue, { color: colors.text }]}>
                    {text.otpDiagnosticsHash}: {diagnosticHashText}
                    {otpRuntimeDiagnostic.appHash.length !== null
                      ? ` (${otpRuntimeDiagnostic.appHash.length})`
                      : ""}
                  </Text>
                  <Text style={[styles.otpDiagnosticValue, { color: colors.text }]}>
                    {text.otpDiagnosticsStart}: {diagnosticStartText}
                  </Text>
                  <Text style={[styles.otpDiagnosticValue, { color: colors.text }]}>
                    {text.otpDiagnosticsMessage}: {diagnosticMessageText}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {phoneLinkStage === "phone" ? (
            <View style={styles.phoneLinkForm}>
              <Text style={[styles.readOnlyNote, { color: colors.textSecondary, marginTop: 0 }]}>
                {text.phoneNumberHint}
              </Text>
              <View style={styles.phoneNumberRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Country code ${phoneCountry.name} ${phoneCountry.code}`}
                  accessibilityState={{ expanded: phoneCountryPickerOpen }}
                  onPress={() => {
                    Keyboard.dismiss();
                    setPhoneCountrySearch("");
                    setPhoneCountryPickerOpen(true);
                  }}
                  disabled={phoneLinkBusy}
                  style={[
                    styles.phoneCountryButton,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.phoneCountryText, { color: colors.text }]}>
                    {phoneCountry.flag} {phoneCountry.code}
                  </Text>
                  <Text style={{ color: colors.textSecondary }}>⌄</Text>
                </Pressable>
                <TextInput
                  ref={phoneInputRef}
                  onFocus={(event) => handleInputFocus(event.nativeEvent.target)}
                  value={phoneDraft}
                  onChangeText={handlePhoneInputChange}
                  placeholder={text.phoneNumberPlaceholder}
                  placeholderTextColor={colors.muted}
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel-national"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!phoneLinkBusy}
                  maxLength={25}
                  accessibilityLabel={`${text.mobile} without country code`}
                  style={[
                    styles.phoneNumberInput,
                    {
                      color: colors.text,
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
              {formattedPhonePreview ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[styles.phoneNumberPreview, { color: colors.textSecondary }]}
                >
                  {text.phoneNumberFormatted}: {formattedPhonePreview}
                </Text>
              ) : null}
              <Modal
                visible={phoneCountryPickerOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setPhoneCountryPickerOpen(false)}
              >
                <View style={styles.phoneCountryScrim}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={text.closeCountryPicker}
                    onPress={() => setPhoneCountryPickerOpen(false)}
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    style={[
                      styles.phoneCountryModal,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.phoneCountryTitle, { color: colors.text }]}>
                      {text.countrySearch}
                    </Text>
                    <TextInput
                      value={phoneCountrySearch}
                      onChangeText={setPhoneCountrySearch}
                      placeholder={text.countrySearch}
                      placeholderTextColor={colors.muted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      accessibilityLabel={text.countrySearch}
                      returnKeyType="search"
                      style={[
                        styles.countrySearchInput,
                        {
                          color: colors.text,
                          backgroundColor: colors.surfaceSecondary,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                    <FlatList
                      data={filteredPhoneCountries}
                      keyExtractor={(country) => country.region}
                      keyboardShouldPersistTaps="handled"
                      initialNumToRender={16}
                      maxToRenderPerBatch={20}
                      windowSize={7}
                      ListEmptyComponent={(
                        <Text style={[styles.noCountryMatches, { color: colors.textSecondary }]}>
                          {text.noCountryMatches}
                        </Text>
                      )}
                      renderItem={({ item: country }) => (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${country.flag} ${country.name}, ${country.code}`}
                          accessibilityState={{ selected: phoneCountry.region === country.region }}
                          onPress={() => selectPhoneCountry(country)}
                          style={[
                            styles.phoneCountryOption,
                            { borderTopColor: colors.border },
                          ]}
                        >
                          <Text style={[styles.phoneCountryOptionText, { color: colors.text }]}>
                            {country.flag}  {country.name}
                          </Text>
                          <Text style={[styles.phoneCountryOptionText, { color: colors.textSecondary }]}>
                            {country.code}
                          </Text>
                        </Pressable>
                      )}
                    />
                  </View>
                </View>
              </Modal>
              {phoneValidationMessage ? (
                <Text
                  accessibilityRole="alert"
                  style={[styles.phoneInputError, { color: colors.danger }]}
                >
                  {phoneValidationMessage}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text.sendCode}
                accessibilityState={{ disabled: phoneLinkBusy || !phoneInputValid }}
                onPress={() => void requestPhoneCode()}
                disabled={phoneLinkBusy || !phoneInputValid}
                style={[
                  styles.primaryButton,
                  { backgroundColor: colors.primary },
                  (phoneLinkBusy || !phoneInputValid) && styles.disabledButton,
                ]}
              >
                {phoneLinkBusy ? (
                  <View style={styles.buttonLoading}>
                    <ActivityIndicator color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>{text.sendingCode}</Text>
                  </View>
                ) : (
                  <Text style={styles.primaryButtonText}>{text.sendCode}</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text.cancelMobileLink}
                onPress={cancelPhoneLink}
                disabled={phoneLinkBusy}
                style={styles.secondaryButton}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                  {text.cancelMobileLink}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {phoneLinkStage === "code" ? (
            <View style={styles.phoneLinkForm}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {text.enterSixDigitCode}
              </Text>
              {otpListenerMessage ? (
                <View>
                  <Text
                    accessibilityLiveRegion="polite"
                    style={[
                      styles.readOnlyNote,
                      {
                        color: otpListenerStatus === "listening" ? colors.primary : colors.textSecondary,
                        marginTop: 0,
                      },
                    ]}
                  >
                    {otpListenerMessage}
                  </Text>
                  {otpListenerFallbackUsed ? (
                    <Text style={[styles.readOnlyNote, { color: colors.textSecondary, marginTop: 2 }]}>
                      {text.otpRetrieverFallback}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <OtpField
                length={6}
                type="numeric"
                value={phoneCode}
                onChange={(value) => {
                  setPhoneCode(value);
                  setPhoneLinkFeedback(null);
                }}
                onComplete={(value) => void submitPhoneCode(value)}
                status={phoneOtpStatus}
                autoFocus
                accessibilityLabel={text.enterSixDigitCode}
                testID="phone-link-otp"
                clearOnError={false}
                variant="box"
                groups={[3, 3]}
                cellStyle={({ isActive }) => ({
                  width: 43,
                  height: 54,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  borderColor: phoneLinkFeedback?.type === "error"
                    ? colors.danger
                    : isActive
                      ? colors.primary
                      : colors.borderStrong,
                  backgroundColor: colors.surface,
                })}
                textStyle={{
                  color: colors.text,
                  fontSize: 20,
                  lineHeight: 26,
                  fontWeight: "600",
                }}
                textInputProps={{
                  accessibilityLabel: text.enterSixDigitCode,
                  keyboardType: "number-pad",
                  textContentType: "oneTimeCode",
                  autoComplete: "sms-otp",
                  onFocus: (event) => handleInputFocus(event.nativeEvent.target),
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text.verifyCode}
                accessibilityState={{
                  disabled: phoneLinkBusy || phoneCode.length !== 6 || phoneOtpExpired,
                }}
                onPress={() => void submitPhoneCode()}
                disabled={phoneLinkBusy || phoneCode.length !== 6 || phoneOtpExpired}
                style={[
                  styles.primaryButton,
                  { backgroundColor: colors.primary },
                  (phoneLinkBusy || phoneCode.length !== 6 || phoneOtpExpired) && styles.disabledButton,
                ]}
              >
                {phoneLinkBusy ? (
                  <View style={styles.buttonLoading}>
                    <ActivityIndicator color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>
                      {phoneRequesting ? text.sendingCode : text.verifyingCode}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.primaryButtonText}>{text.verifyCode}</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={phoneResendSeconds > 0
                  ? `${text.resendCodeIn} ${phoneResendSeconds} seconds`
                  : text.resendCode}
                accessibilityState={{ disabled: phoneResendSeconds > 0 || phoneLinkBusy }}
                onPress={() => void requestPhoneCode()}
                disabled={phoneResendSeconds > 0 || phoneLinkBusy}
                style={[
                  styles.secondaryButton,
                  { borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
                  (phoneResendSeconds > 0 || phoneLinkBusy) && styles.disabledButton,
                ]}
              >
                <Text style={[styles.secondaryButtonText, {
                  color: phoneResendSeconds > 0 || phoneLinkBusy ? colors.muted : colors.primary,
                }]}>
                  {phoneRequesting
                    ? text.sendingCode
                    : phoneResendSeconds > 0
                      ? `${text.resendCodeIn} ${phoneResendSeconds}s`
                      : text.resendCode}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text.cancelMobileLink}
                onPress={cancelPhoneLink}
                disabled={phoneLinkBusy}
                style={styles.secondaryButton}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                  {text.cancelMobileLink}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {phoneLinkFeedback ? (
            <View style={[
              styles.feedbackBox,
              {
                backgroundColor: phoneLinkFeedback.type === "success" ? colors.primarySoft : colors.surfaceSecondary,
                borderColor: phoneLinkFeedback.type === "success" ? colors.success : colors.danger,
              },
            ]}>
              <Text style={{
                color: phoneLinkFeedback.type === "success" ? colors.success : colors.danger,
                fontSize: 12,
                fontWeight: "700",
              }}>
                {phoneLinkFeedback.message}
              </Text>
            </View>
          ) : null}
        </View>

        {businesses.length > 1 ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>{businesses.map((entry, index) => <Pressable key={entry.business_id} accessibilityRole="button" accessibilityState={{ selected: selectedBusinessIndex === index }} onPress={() => setSelectedBusinessIndex(index)} style={{ minHeight: 42, justifyContent: "center", paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: selectedBusinessIndex === index ? colors.primary : colors.border, backgroundColor: selectedBusinessIndex === index ? colors.primarySoft : colors.surface }}><Text style={{ color: selectedBusinessIndex === index ? colors.primary : colors.text, fontWeight: "600" }}>{entry.business_name}</Text></Pressable>)}</View> : null}

        {business && (
          <View
            style={[
              styles.section,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.profileHeader}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.text },
                ]}
              >
                {text.businessProfile}
              </Text>

              <View
                style={[
                  styles.roleBadge,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Text
                  style={[
                    styles.roleBadgeText,
                    { color: colors.primary },
                  ]}
                >
                  {isOwner ? text.owner : text.staff}
                </Text>
              </View>
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {text.businessName}
            </Text>

            {isEditingBusinessDetails && isOwner ? (
              <TextInput
                onFocus={(event) => handleInputFocus(event.nativeEvent.target)}
                value={businessNameDraft}
                onChangeText={setBusinessNameDraft}
                placeholder={text.businessName}
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                editable={!isSavingBusinessDetails}
                maxLength={150}
                style={[
                  styles.gstinInput,
                  {
                    color: colors.text,
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              />
            ) : (
              <Text style={[styles.fieldValue, { color: colors.text }]}>
                {business.business_name}
              </Text>
            )}

            <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {text.businessType}
            </Text>

            {isEditingBusinessDetails && isOwner ? (
              <TextInput
                onFocus={(event) => handleInputFocus(event.nativeEvent.target)}
                value={businessTypeDraft}
                onChangeText={setBusinessTypeDraft}
                placeholder={text.businessType}
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                editable={!isSavingBusinessDetails}
                maxLength={80}
                style={[
                  styles.gstinInput,
                  {
                    color: colors.text,
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              />
            ) : (
              <Text style={[styles.fieldValue, { color: colors.text }]}>
                {business.business_type}
              </Text>
            )}

            {isOwner && (
              <View style={styles.actionGroup}>
                {isEditingBusinessDetails ? (
                  <>
                    <Pressable
                      style={[
                        styles.primaryButton,
                        { backgroundColor: colors.primary },
                        isSavingBusinessDetails && styles.disabledButton,
                      ]}
                      onPress={saveBusinessDetails}
                      disabled={isSavingBusinessDetails}
                    >
                      {isSavingBusinessDetails ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryButtonText}>
                          {text.saveBusinessDetails}
                        </Text>
                      )}
                    </Pressable>
                    <Pressable
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.border,
                          backgroundColor: colors.surfaceSecondary,
                        },
                      ]}
                      onPress={cancelBusinessDetailsEdit}
                      disabled={isSavingBusinessDetails}
                    >
                      <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                        {text.cancel}
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    style={[
                      styles.secondaryButton,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceSecondary,
                      },
                    ]}
                    onPress={() => {
                      setBusinessDetailsFeedback(null);
                      setIsEditingBusinessDetails(true);
                    }}
                  >
                    <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>
                      {text.editBusinessDetails}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {businessDetailsFeedback && (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor:
                      businessDetailsFeedback.type === "success"
                        ? colors.primarySoft
                        : colors.surfaceSecondary,
                    borderColor:
                      businessDetailsFeedback.type === "success"
                        ? colors.success
                        : colors.danger,
                  },
                ]}
              >
                <Text
                  style={{
                    color:
                      businessDetailsFeedback.type === "success"
                        ? colors.success
                        : colors.danger,
                    fontSize: 12,
                    fontWeight: "700",
                  }}
                >
                  {businessDetailsFeedback.message}
                </Text>
              </View>
            )}

            <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />

            <View style={styles.gstinHeader}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {text.gstin}
              </Text>

              {isDemoGstin && (
                <Text style={[styles.demoLabel, { color: colors.warning }]}>
                  {text.demoPlaceholder}
                </Text>
              )}
            </View>

            {isEditing && isOwner ? (
              <TextInput
              onFocus={(event) => handleInputFocus(event.nativeEvent.target)}
                value={gstinDraft}
                onChangeText={setGstinDraft}
                placeholder="Enter GSTIN"
                placeholderTextColor={colors.muted}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!isSaving}
                maxLength={40}
                style={[
                  styles.gstinInput,
                  {
                    color: colors.text,
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              />
            ) : (
              <Text
                selectable
                style={[styles.gstinValue, { color: colors.text }]}
              >
                {currentGstin || text.notAdded}
              </Text>
            )}

            {isOwner && (
              isEditing ? (
                <View style={styles.actionGroup}>
                  <Pressable
                    style={[
                      styles.primaryButton,
                      { backgroundColor: colors.primary },
                      isSaving && styles.disabledButton,
                    ]}
                    onPress={handleSave}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryButtonText}>
                        {text.save}
                      </Text>
                    )}
                  </Pressable>

                  <Pressable
                    style={[
                      styles.secondaryButton,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceSecondary,
                      },
                    ]}
                    onPress={handleCancel}
                    disabled={isSaving}
                  >
                    <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                      {text.cancel}
                    </Text>
                  </Pressable>

                  {!!currentGstin && (
                    <Pressable
                      style={[
                        styles.clearButton,
                        { borderColor: colors.danger },
                        isSaving && styles.disabledButton,
                      ]}
                      onPress={handleClear}
                      disabled={isSaving}
                    >
                      <Text style={[styles.clearButtonText, { color: colors.danger }]}>
                        {text.clear}
                      </Text>
                    </Pressable>
                  )}

                  {confirmingClear && (
                    <View
                      style={[
                        styles.confirmBox,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <Text style={[styles.confirmText, { color: colors.text }]}>
                        {text.confirmClear}
                      </Text>

                      <Pressable
                        style={[styles.confirmButton, { backgroundColor: colors.danger }]}
                        onPress={() => updateGstin(null)}
                        disabled={isSaving}
                      >
                        <Text style={styles.primaryButtonText}>
                          {isSaving ? text.saving : text.confirm}
                        </Text>
                      </Pressable>

                      <Pressable
                        style={styles.keepButton}
                        onPress={() => setConfirmingClear(false)}
                        disabled={isSaving}
                      >
                        <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                          {text.keep}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ) : (
                <Pressable
                  style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    setFeedback(null);
                    setIsEditing(true);
                  }}
                >
                  <Text style={styles.primaryButtonText}>
                    {text.edit}
                  </Text>
                </Pressable>
              )
            )}

            {!isOwner && (
              <Text style={[styles.readOnlyNote, { color: colors.textSecondary }]}>
                {text.readOnly}
              </Text>
            )}

            {feedback && (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor:
                      feedback.type === "success"
                        ? colors.primarySoft
                        : colors.surfaceSecondary,
                    borderColor:
                      feedback.type === "success"
                        ? colors.success
                        : colors.danger,
                  },
                ]}
              >
                <Text
                  style={{
                    color:
                      feedback.type === "success"
                        ? colors.success
                        : colors.danger,
                    fontSize: 12,
                    fontWeight: "700",
                  }}
                >
                  {feedback.message}
                </Text>
              </View>
            )}

            <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {text.gstSupplierState}
            </Text>
            <Text style={[styles.description, { color: colors.textSecondary, textAlign: "justify" }]}>
              {text.gstSupplierStateHint}
            </Text>
            <TextInput
              onFocus={(event) => handleInputFocus(event.nativeEvent.target)}
              value={gstSupplierStateDraft}
              onChangeText={(value) => setGstSupplierStateDraft(value.replace(/[^0-9]/g, "").slice(0, 2))}
              placeholder="e.g. 27"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              maxLength={2}
              editable={isOwner && !isSavingGstSupplierState}
              accessibilityLabel={text.gstSupplierState}
              style={[
                styles.gstinInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            />
            {isOwner ? (
              <Pressable
                style={[styles.primaryButton, { backgroundColor: colors.primary }, isSavingGstSupplierState && styles.disabledButton]}
                onPress={saveGstSupplierState}
                disabled={isSavingGstSupplierState}
                accessibilityRole="button"
              >
                {isSavingGstSupplierState ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryButtonText}>{text.saveGstSupplierState}</Text>
                )}
              </Pressable>
            ) : (
              <Text style={[styles.gstinValue, { color: colors.text }]}>
                {currentGstSupplierStateCode || text.notAdded}
              </Text>
            )}
            {gstSupplierStateFeedback ? (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: gstSupplierStateFeedback.type === "success" ? colors.primarySoft : colors.surfaceSecondary,
                    borderColor: gstSupplierStateFeedback.type === "success" ? colors.success : colors.danger,
                  },
                ]}
              >
                <Text style={{ color: gstSupplierStateFeedback.type === "success" ? colors.success : colors.danger, fontSize: 12, fontWeight: "700" }}>
                  {gstSupplierStateFeedback.message}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {business ? <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Invoice identity & payment details</Text>
          <Text style={[styles.description, { color: colors.textSecondary, marginBottom: 12 }]}>These settings apply only to {business.business_name} and are snapshotted on new invoices. Existing invoices keep their saved details.</Text>
          {([
            ["address", "Business address"], ["phone", "Business phone"], ["email", "Business email"], ["invoice_prefix", "Invoice number prefix"],
            ["payment_instructions", "Payment instructions"], ["upi_payee_name", "UPI payee name"], ["upi_id", "UPI ID"], ["authorized_signatory_name", "Authorized signatory"],
          ] as const).map(([key, label]) => <View key={key} style={styles.targetField}><Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text><TextInput onFocus={(event) => handleInputFocus(event.nativeEvent.target)} value={invoiceProfile[key]} onChangeText={(value) => setInvoiceProfile((current) => ({ ...current, [key]: value }))} placeholder={label} placeholderTextColor={colors.muted} editable={isOwner && !invoiceProfileSaving} multiline={key === "address" || key === "payment_instructions"} autoCapitalize={key === "email" || key === "upi_id" ? "none" : "sentences"} style={[styles.gstinInput, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border, marginBottom: 0 }]} /></View>)}
          <Text style={[styles.description, { color: colors.textSecondary, marginTop: 10 }]}>Add each business’s original images. ARTHIQ preserves the selected image bytes in the invoice profile; no QR is generated.</Text>
          {([
            ["upi_qr_data_uri", "Configure business UPI QR"], ["logo_data_uri", "Configure business logo"], ["signature_data_uri", "Configure signatory image"],
          ] as const).map(([key, label]) => <Pressable key={key} accessibilityRole="button" onPress={() => void pickInvoiceImage(key)} disabled={!isOwner || invoiceProfileSaving} style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}><Text style={[styles.secondaryButtonText, { color: colors.text }]}>{invoiceProfile[key] ? `${label} · image selected` : label}</Text></Pressable>)}
          {isOwner ? <Pressable accessibilityRole="button" style={[styles.primaryButton, { backgroundColor: colors.primary }, invoiceProfileSaving && styles.disabledButton]} onPress={() => void saveInvoiceProfile()} disabled={invoiceProfileSaving}>{invoiceProfileSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Save invoice profile</Text>}</Pressable> : <Text style={[styles.readOnlyNote, { color: colors.textSecondary }]}>Only the business owner can update invoice identity and payment details.</Text>}
          {invoiceProfileFeedback ? <Text style={[styles.targetHint, { color: invoiceProfileFeedback.includes("could not") || invoiceProfileFeedback.includes("Choose") || invoiceProfileFeedback.includes("too large") ? colors.danger : colors.textSecondary }]}>{invoiceProfileFeedback}</Text> : null}
        </View> : null}

        {business && (
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {text.salesTargets}
            </Text>
            <Text style={[styles.description, { color: colors.textSecondary, marginBottom: 16 }]}>
              {text.salesTargetsDescription}
            </Text>

            {targetsLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <>
                {([
                  ["daily", text.dailyTarget],
                  ["weekly", text.weeklyTarget],
                  ["monthly", text.monthlyTarget],
                ] as const).map(([key, label]) => (
                  <View key={key} style={styles.targetField}>
                    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>
                    <TextInput
                      onFocus={(event) => handleInputFocus(event.nativeEvent.target)}
                      value={targetsDraft[key]}
                      onChangeText={(value) => setTargetsDraft((current) => ({ ...current, [key]: value.replace(/[^0-9.]/g, "") }))}
                      placeholder="e.g. 5000"
                      placeholderTextColor={colors.muted}
                      keyboardType="decimal-pad"
                      editable={isOwner && !targetsSaving}
                      style={[styles.gstinInput, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border, marginBottom: 0 }]}
                    />
                  </View>
                ))}
                <Text style={[styles.targetHint, { color: colors.textSecondary }]}>{text.targetHint}</Text>

                {isOwner ? (
                  <>
                    <Pressable
                      style={[styles.primaryButton, { backgroundColor: colors.primary }, targetsSaving && styles.disabledButton]}
                      onPress={() => saveSalesTargets(false)}
                      disabled={targetsSaving}
                    >
                      {targetsSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>{text.saveTargets}</Text>}
                    </Pressable>
                    <Pressable
                      style={[styles.clearButton, { borderColor: colors.danger }, targetsSaving && styles.disabledButton]}
                      onPress={() => saveSalesTargets(true)}
                      disabled={targetsSaving || (!targetsDraft.daily && !targetsDraft.weekly && !targetsDraft.monthly)}
                    >
                      <Text style={[styles.clearButtonText, { color: colors.danger }]}>{text.clearTargets}</Text>
                    </Pressable>
                  </>
                ) : (
                  <Text style={[styles.readOnlyNote, { color: colors.textSecondary }]}>{text.targetsReadOnly}</Text>
                )}
              </>
            )}

            {targetsFeedback && (
              <View style={[styles.feedbackBox, {
                backgroundColor: targetsFeedback.type === "success" ? colors.primarySoft : colors.surfaceSecondary,
                borderColor: targetsFeedback.type === "success" ? colors.success : colors.danger,
              }]}>
                <Text style={{ color: targetsFeedback.type === "success" ? colors.success : colors.danger, fontSize: 12, fontWeight: "700" }}>
                  {targetsFeedback.message}
                </Text>
              </View>
            )}
          </View>
        )}

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t("appearance")}
          </Text>
          {(["light", "dark", "system"] as const).map((item) => (
            <Pressable
              key={item}
              accessibilityRole="radio"
              accessibilityState={{ checked: preference === item }}
              onPress={() => void setTheme(item)}
              style={[
                styles.option,
                {
                  backgroundColor: preference === item ? colors.primarySoft : colors.surfaceSecondary,
                  borderColor: preference === item ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: colors.text, fontWeight: "600" }}>
                {item === "light" ? t("lightMode") : item === "dark" ? t("darkMode") : "System"}
              </Text>
              <Text style={{ color: colors.primary }}>{preference === item ? "✓" : ""}</Text>
            </Pressable>
          ))}
        </View>

        {business ? (
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`POS & Business Rules, ${posExpanded ? "collapse" : "expand"}`}
              accessibilityState={{ expanded: posExpanded }}
              onPress={() => toggleAccordion(posExpanded, setPosExpanded)}
              style={styles.accordionHeader}
            >
              <View style={styles.accordionTitleBlock}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>POS & Business Rules</Text>
                <Text style={[styles.accordionStatus, { color: colors.success }]}>Billing supported</Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textSecondary }]}>
                {posExpanded ? "⌃" : "⌄"}
              </Text>
            </Pressable>
            {posExpanded ? (
              <View style={styles.accordionContent}>
                <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>Invoice prefix</Text>
                  <Text style={[styles.statusValue, { color: colors.text }]}>{invoiceProfile.invoice_prefix || "INV"}</Text>
                </View>
                <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>Supplier GST state</Text>
                  <Text style={[styles.statusValue, { color: colors.text }]}>{currentGstSupplierStateCode || "Not set"}</Text>
                </View>
                <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>Cash/UPI/card/bank billing</Text>
                  <Text style={[styles.statusValue, { color: colors.success }]}>Supported</Text>
                </View>
                <Text style={[styles.targetHint, { color: colors.textSecondary }]}>
                  Invoice numbers remain allocated by the existing atomic backend counter. GST-inclusive billing and money fields use half-up two-decimal rounding; no alternate cash-rounding rule is enabled.
                </Text>

                <Text style={[styles.subsectionTitle, { color: colors.text }]}>Terminal Peripherals</Text>
                <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>Barcode camera</Text>
                  <Text style={[styles.statusValue, { color: cameraPermission?.granted ? colors.success : colors.warning }]}>
                    {Platform.OS === "web"
                      ? "Unavailable on Web"
                      : cameraPermission?.granted
                        ? "Permission granted"
                        : cameraPermission?.canAskAgain === false
                          ? "Permission denied"
                          : "Permission not granted"}
                  </Text>
                </View>
                {Platform.OS !== "web" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: cameraPermission?.granted }}
                    disabled={cameraPermission?.granted}
                    onPress={() => {
                      if (cameraPermission?.canAskAgain === false) {
                        void Linking.openSettings();
                      } else {
                        void requestCameraPermission();
                      }
                    }}
                    style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                  >
                    <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>
                      {cameraPermission?.canAskAgain === false ? "Open app settings" : cameraPermission?.granted ? "Camera enabled" : "Allow camera"}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/(tabs)/products")}
                  style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                >
                  <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Open barcode scanner</Text>
                </Pressable>

                <Text style={[styles.targetHint, { color: colors.textSecondary }]}>
                  Invoices can use the system print/share dialog. Direct printer and ESC/POS readiness are not claimed until verified.
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Automation & Alerts, ${automationExpanded ? "collapse" : "expand"}`}
            accessibilityState={{ expanded: automationExpanded }}
            onPress={() => toggleAccordion(automationExpanded, setAutomationExpanded)}
            style={styles.accordionHeader}
          >
            <View style={styles.accordionTitleBlock}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Automation & Alerts</Text>
              <Text style={[styles.accordionStatus, { color: colors.success }]}>Low-stock available</Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textSecondary }]}>
              {automationExpanded ? "⌃" : "⌄"}
            </Text>
          </Pressable>
          {automationExpanded ? (
            <View style={styles.accordionContent}>
              <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>Low-stock review</Text>
                <Text style={[styles.statusValue, { color: colors.success }]}>Available</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/(tabs)/inventory")}
                style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Open low-stock inventory</Text>
              </Pressable>
              <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>WhatsApp automation</Text>
                <Text style={[styles.statusValue, { color: whatsappStatus === "not_connected" || whatsappStatus === "unavailable" ? colors.warning : colors.text }]}>
                  {getWhatsappStatusLabel(whatsappStatus)}
                </Text>
              </View>
              <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>Push/SMS automation</Text>
                <Text style={[styles.statusValue, { color: colors.warning }]}>No active service</Text>
              </View>
              <Text style={[styles.targetHint, { color: colors.textSecondary }]}>
                WhatsApp is a review-and-send handoff only. ARTHIQ does not claim message delivery or provide fake automation status.
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Help & Compliance</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/(tabs)/gst-calculator")}
            style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
          >
            <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Open GST calculator</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openURL("https://github.com/Rashid941/ARTHIQ/blob/main/docs/DEVELOPMENT_STATUS.md")}
            style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
          >
            <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Open project status</Text>
          </Pressable>
          <Text style={[styles.targetHint, { color: colors.textSecondary }]}>
            GST component reporting is intentionally limited to supported ordinary domestic-goods cases. It is not legal or accounting certification.
          </Text>
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("language")}, ${languageExpanded ? "collapse" : "expand"}`}
            accessibilityState={{ expanded: languageExpanded }}
            onPress={() => toggleAccordion(languageExpanded, setLanguageExpanded)}
            style={styles.accordionHeader}
          >
            <View style={styles.accordionTitleBlock}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("language")}</Text>
              <Text style={[styles.accordionStatus, { color: colors.textSecondary }]}>
                {languages.find((item) => item.value === language)?.label ?? "English"}
              </Text>
            </View>
            <Text style={[styles.chevron, { color: colors.textSecondary }]}>
              {languageExpanded ? "⌃" : "⌄"}
            </Text>
          </Pressable>
          {languageExpanded ? (
            <View style={styles.accordionContent}>
              {languages.map((item) => {
                const selected = language === item.value;
                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setLanguage(item.value)}
                    style={[
                      styles.option,
                      {
                        backgroundColor: selected ? colors.primarySoft : colors.surfaceSecondary,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.text, fontWeight: "600" }}>{item.label}</Text>
                    <Text style={{ color: colors.primary }}>{selected ? "✓" : ""}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Terminal Security</Text>
          <Text style={[styles.readOnlyNote, { color: colors.textSecondary, marginTop: 8 }]}>
            {text.sessionSecurityHint}
          </Text>
          {confirmingLogout ? (
            <View style={[styles.confirmBox, { backgroundColor: colors.dangerSoft, marginTop: 14 }]}>
              <Text style={[styles.confirmText, { color: colors.text }]}>{text.confirmSignOut}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text.confirmSignOutAction}
                accessibilityState={{ disabled: loggingOut }}
                disabled={loggingOut}
                onPress={() => void confirmLogout()}
                style={[styles.confirmButton, { backgroundColor: colors.danger }]}
              >
                <Text style={styles.primaryButtonText}>
                  {loggingOut ? text.signingOut : text.confirmSignOutAction}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={text.keepSignedIn}
                disabled={loggingOut}
                onPress={() => setConfirmingLogout(false)}
                style={styles.keepButton}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.text }]}>
                  {text.keepSignedIn}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={text.signOut}
              onPress={() => setConfirmingLogout(true)}
              style={[
                styles.secondaryButton,
                { borderColor: colors.danger, backgroundColor: colors.dangerSoft, marginTop: 14 },
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: colors.danger }]}>
                {text.signOut}
              </Text>
            </Pressable>
          )}
        </View>

        </Modal>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 22,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 28,
    fontWeight: "800",
  },
  description: {
    fontSize: 14,
    marginTop: 8,
    marginBottom: 24,
  },
  section: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    marginBottom: 18,
  },
  profileHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
  },
  fieldValue: {
    fontSize: 15,
    fontWeight: "600",
  },
  fieldDivider: {
    height: 1,
    marginVertical: 15,
  },
  phoneLinkForm: {
    gap: 8,
    marginTop: 12,
  },
  phoneNumberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  phoneCountryButton: {
    minHeight: 48,
    minWidth: 112,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginTop: 5,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  phoneCountryText: {
    fontSize: 13,
    fontWeight: "700",
  },
  phoneNumberInput: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: "600",
    marginTop: 5,
    marginBottom: 14,
  },
  phoneNumberPreview: {
    fontSize: 12,
    marginTop: -8,
    marginBottom: 5,
  },
  phoneCountryScrim: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 22,
  },
  phoneCountryModal: {
    height: "82%",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  phoneCountryTitle: {
    fontSize: 16,
    fontWeight: "700",
    paddingVertical: 10,
  },
  countrySearchInput: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    fontSize: 14,
  },
  noCountryMatches: {
    paddingVertical: 18,
    fontSize: 13,
    textAlign: "center",
  },
  phoneCountryOption: {
    minHeight: 48,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  phoneCountryOptionText: {
    fontSize: 14,
    fontWeight: "600",
  },
  phoneInputError: {
    fontSize: 12,
    fontWeight: "600",
  },
  otpDiagnosticBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    gap: 6,
  },
  otpDiagnosticValue: {
    fontSize: 12,
    lineHeight: 18,
  },
  buttonLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  gstinHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  demoLabel: {
    fontSize: 10,
    fontWeight: "700",
  },
  gstinValue: {
    fontSize: 14,
    fontWeight: "700",
    marginTop: 4,
    marginBottom: 16,
  },
  gstinInput: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 13,
    fontSize: 14,
    fontWeight: "600",
    marginTop: 5,
    marginBottom: 14,
  },
  actionGroup: {
    gap: 9,
    marginTop: 2,
  },
  primaryButton: {
    minHeight: 46,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    marginTop: 14,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryButton: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    fontSize: 13,
    fontWeight: "700",
  },
  clearButton: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  clearButtonText: {
    fontSize: 13,
    fontWeight: "700",
  },
  confirmBox: {
    borderRadius: 10,
    padding: 12,
    gap: 8,
    marginTop: 5,
  },
  confirmText: {
    fontSize: 13,
    fontWeight: "600",
  },
  confirmButton: {
    minHeight: 42,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  keepButton: {
    minHeight: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  feedbackBox: {
    borderWidth: 1,
    borderRadius: 9,
    padding: 11,
    marginTop: 14,
  },
  readOnlyNote: {
    fontSize: 11,
    marginTop: 14,
  },
  disabledButton: {
    opacity: 0.6,
  },
  targetField: {
    marginBottom: 14,
  },
  targetHint: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  statusRow: {
    minHeight: 48,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  statusLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  statusValue: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
  },
  option: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    marginTop: 9,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  accordionHeader: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  accordionTitleBlock: {
    flex: 1,
    gap: 4,
  },
  accordionStatus: {
    fontSize: 12,
    fontWeight: "700",
  },
  chevron: {
    width: 32,
    minHeight: 32,
    textAlign: "center",
    textAlignVertical: "center",
    fontSize: 24,
    lineHeight: 32,
  },
  accordionContent: {
    paddingTop: 8,
  },
  subsectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    marginTop: 18,
    marginBottom: 8,
  },
  peripheralRow: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  peripheralTextBlock: {
    flex: 1,
    gap: 4,
  },
});
