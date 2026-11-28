import pmoLogo from "@/assets/pmo-logo.jpg"
import { LoginForm } from "@/features/auth/login-form"
import { useI18n } from "@/features/i18n/i18n-provider"
import { LanguageSelect } from "@/features/i18n/language-select" // feature:i18n

export function LoginPage() {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative flex flex-col justify-center p-6 md:p-10">
        <div className="absolute top-6 right-6 md:top-10 md:right-10">
          <LanguageSelect /> {/* feature:i18n */}
        </div>
        <div className="flex items-center justify-center">
          <div className="w-full max-w-xs">
            <LoginForm />
          </div>
        </div>
      </div>
      <BrandPanel />
    </div>
  )
}

function BrandPanel() {
  const { t } = useI18n()

  return (
    <div className="relative hidden overflow-hidden bg-[#255a66] lg:flex lg:flex-col lg:items-center lg:justify-center">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#3a6f7a] via-[#255a66] to-[#123f4a]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-1/4 -bottom-1/3 size-[600px] rounded-full bg-white/5 blur-3xl"
      />
      <div className="relative flex flex-col items-center px-10 text-center">
        <div className="relative">
          <div
            aria-hidden
            className="absolute -inset-8 rounded-full bg-white/15 blur-2xl"
          />
          <div className="relative flex size-64 items-center justify-center overflow-hidden rounded-full bg-white shadow-2xl ring-1 ring-white/50 sm:size-72">
            <img
              src={pmoLogo}
              alt="Office of the Prime Minister"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
        <h2 className="mt-6 text-3xl font-semibold tracking-tight text-white">
          {t("PMO Office")}
        </h2>
        <p className="mt-3 text-xs font-medium tracking-[0.3em] text-white/70 uppercase">
          {t("Learning Management System")}
        </p>
        <p className="mt-6 max-w-xs text-sm leading-relaxed text-white/70">
          {t(
            "Learn, track, and manage your training programs all in one place."
          )}
        </p>
      </div>
    </div>
  )
}
