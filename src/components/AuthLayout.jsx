import React from "react";

export default function AuthLayout({ imageSrc, logoSrc, title, subtitle, footer, children }) {
  const hasImage = Boolean(imageSrc && imageSrc.trim());
  const hasLogo = Boolean(logoSrc && logoSrc.trim());

  return (
    <div
      dir="rtl"
      className="flex min-h-screen w-full items-center justify-center bg-transparent px-4 py-6 font-body sm:px-6 sm:py-10"
    >
      <div className="w-full max-w-[960px] rounded-[2rem] bg-white p-2.5 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.25)] sm:rounded-[2.5rem] sm:p-4 lg:p-6">
        <div className="flex flex-col lg:h-[540px] lg:flex-row lg:gap-2">
          {/* فرم — در دسکتاپ سمت راست کارت؛ سه فضای خالی هم‌اندازه بالا، بین لوگو و متن و پایین */}
          <div className="-my-2.5 flex min-h-[512px] flex-1 flex-col items-center px-4 sm:-my-4 sm:min-h-[528px] sm:px-8 lg:-my-6 lg:h-[588px] lg:min-h-0 lg:px-10">
            <div className="flex w-full max-w-[340px] flex-1 flex-col items-center">
              <div className="min-h-[8px] flex-1" aria-hidden="true" />

              {hasLogo && (
                <img
                  src={logoSrc}
                  alt="لوگو"
                  className="h-12 w-auto max-w-[210px] shrink-0 object-contain sm:h-14"
                />
              )}

              {hasLogo && <div className="min-h-[8px] flex-1" aria-hidden="true" />}

              <div className="w-full shrink-0">
                <div className="mb-10 text-center">
                  <h1 className="text-[2rem] font-extrabold leading-tight tracking-tight text-[#1c1d21] sm:text-[2.25rem]">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="mt-2.5 text-[13px] leading-6 text-[#8a8a8a]">{subtitle}</p>
                  )}
                </div>

                {children}

                {footer && (
                  <p className="mt-7 text-center text-xs text-[#8a8a8a]">{footer}</p>
                )}
              </div>

              <div className="min-h-[8px] flex-1" aria-hidden="true" />
            </div>
          </div>

          {/* تصویر — قاب ثابت در دسکتاپ؛ در موبایل پنهان است */}
          <div className="hidden lg:block lg:h-full lg:w-[48%] lg:shrink-0">
            <div
              className="relative h-full w-full overflow-hidden rounded-[1.9rem] bg-[#f1f1f1]"
              aria-hidden={!hasImage}
            >
              {hasImage && (
                <img
                  src={imageSrc}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
