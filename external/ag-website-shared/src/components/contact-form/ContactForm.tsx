import { ConsentCheckbox } from '@ag-website-shared/components/consent-fields/ConsentCheckbox';
import { ProcessingNotice } from '@ag-website-shared/components/consent-fields/ProcessingNotice';
import { CONSENT_LABELS } from '@ag-website-shared/components/consent-fields/consentMessages';
import type { CaptchaTicker } from '@ag-website-shared/components/contact-form/initCaptcha';
import { initCaptcha } from '@ag-website-shared/components/contact-form/initCaptcha';
import { Icon } from '@ag-website-shared/components/icon/Icon';
import {
    CONSENT_FIELD_IDS,
    CONTACT_FORM_DATA,
    PRICING_FORM_FIELD_IDS,
    RECAPTCHA_URL,
    STUDIO_FORM_DATA,
} from '@ag-website-shared/constants';
import { LIBRARY } from '@constants';
import { getIsDev, getIsProduction } from '@utils/env';
import classnames from 'classnames';
import type { ChangeEvent, FunctionComponent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import styles from './ContactForm.module.scss';
import { CONTACT_EMAIL, RETURN_URLS } from './constants';
import { useContactFormMonitoring } from './useContactFormMonitoring';
import { watchRecaptchaLoad } from './watchRecaptchaLoad';

const contactFormData = LIBRARY === 'studio' ? STUDIO_FORM_DATA : CONTACT_FORM_DATA;

const {
    actionUrl,
    orgId,
    textAreaId,
    leadSource,
    messagePlaceholder,
    formLocationId,
    enquiryTypeId,
    captchaSiteKey,
    captchaSettingsKeyName,
} = getIsProduction() ? contactFormData.production : contactFormData.default;

const { marketingEmailConsentId, emailTrackingConsentId, franceOrItalyId } = getIsProduction()
    ? CONSENT_FIELD_IDS.production
    : CONSENT_FIELD_IDS.default;

const { productOfInterestId, applicationAudienceId } = getIsProduction()
    ? PRICING_FORM_FIELD_IDS.production
    : PRICING_FORM_FIELD_IDS.default;

const isDev = getIsDev();

const ENQUIRY_TYPE_OPTIONS = [
    'Sales',
    'Request for Demo',
    'Technical Support',
    'Press/Media',
    'Partnerships',
    'General',
] as const;

const PRODUCT_OF_INTEREST_OPTIONS = ['AG Grid', 'AG Charts', 'Enterprise Bundle', 'AG Studio'] as const;

const APPLICATION_AUDIENCE_OPTIONS = [
    'Internal users',
    'External customers or other external users',
    'Both',
    'Not sure',
] as const;

/**
 * Field length limits match those of the backend the form submits to
 */
const MAX_LENGTHS = {
    firstName: 40,
    lastName: 80,
    company: 255,
    email: 80,
} as const;

const maxLengthRule = (value: number) => ({
    value,
    message: `Max ${value} characters`,
});

type FormValues = {
    first_name: string;
    last_name: string;
    email: string;
} & Record<string, string>;

export type ContactFormLocation =
    | 'About page'
    | 'Grid pricing page'
    | 'Charts pricing page'
    | 'Studio pricing page'
    | 'Grid Contact page'
    | 'Charts Contact page'
    | 'Studio Contact page';

interface Props {
    formLocation: ContactFormLocation;
    hideMessage?: boolean;
    submitLabel?: string;
    showPricingFields?: boolean;
}

const RECAPTCHA_READY_CALLBACK = 'agOnRecaptchaReady';
const RECAPTCHA_READY_PROMISE = 'agRecaptchaReady';
const RECAPTCHA_LOAD_TIMEOUT_MILLIS = 10_000;

/**
 * Loads reCAPTCHA once per page, in explicit-render mode.
 *
 * `api.js` auto-renders every `.g-recaptcha` container exactly once, when it first executes.
 * The Astro client router swaps pages without a reload, so `window.grecaptcha` outlives the
 * container it rendered into and a later visit to this page is left with a fresh, empty one.
 * Explicit mode hands rendering to the caller, which renders on each mount instead.
 *
 * The in-flight promise lives on `window` rather than in a module variable because what it
 * guards is global: the injected script tag and the `grecaptcha` it defines. A second module
 * instance has to join the load already under way instead of appending a duplicate script.
 */
function loadRecaptcha(): Promise<void> {
    const globals = window as any;
    globals[RECAPTCHA_READY_PROMISE] ??= new Promise<void>((resolve, reject) => {
        if (globals.grecaptcha?.render != null) {
            resolve();
            return;
        }
        globals[RECAPTCHA_READY_CALLBACK] = resolve;
        const script = document.createElement('script');
        script.id = 'grecaptcha-script';
        script.src = `${RECAPTCHA_URL}?render=explicit&onload=${RECAPTCHA_READY_CALLBACK}`;
        script.async = true;
        script.defer = true;
        script.onerror = () => {
            // Drop the cached promise so a later mount retries the load.
            globals[RECAPTCHA_READY_PROMISE] = undefined;
            reject(new Error(`Failed to load reCAPTCHA from ${RECAPTCHA_URL}`));
        };
        document.head.appendChild(script);
    });
    return globals[RECAPTCHA_READY_PROMISE];
}

export const ContactForm: FunctionComponent<Props> = ({
    formLocation = 'About page',
    hideMessage,
    submitLabel,
    showPricingFields,
}: Props) => {
    const formRef = useRef<HTMLFormElement>(null);
    const captchaRef = useRef<HTMLDivElement>(null);
    const captchaWidgetId = useRef<number | null>(null);
    const captchaTimestamp = useRef('');
    const reapplyCaptchaTimestamp = useRef<(() => void) | null>(null);
    const [isDebug, setIsDebug] = useState(isDev);
    const [returnUrl, setReturnUrl] = useState(RETURN_URLS.success);
    const [isDisabled, setIsDisabled] = useState(false);
    const [captchaError, setCaptchaError] = useState(false);
    const [captchaLoadFailed, setCaptchaLoadFailed] = useState(false);

    const [isFranceOrItaly, setIsFranceOrItaly] = useState(false);

    const {
        onFormInteraction,
        trackInvalidSubmit,
        trackCaptchaIncomplete,
        trackSubmit,
        captchaCallbacks,
        trackCaptchaLoadFailed,
    } = useContactFormMonitoring(formLocation);

    const {
        register,
        handleSubmit,
        setValue,
        getValues,
        formState: { errors },
    } = useForm<FormValues>({
        // Validate on first blur, then re-validate on every change, so a message
        // clears the moment the field is corrected. Plain 'onBlur' only re-validates
        // on the next blur, which leaves a stale error next to a ticked checkbox.
        mode: 'onTouched',
    });

    // Email tracking consent only applies to France and Italy, so hiding it must also
    // withdraw it — never submit a consent the visitor can no longer see
    const handleFranceOrItalyChange = useCallback(
        (e: ChangeEvent<HTMLInputElement>) => {
            const { checked } = e.target;
            setIsFranceOrItaly(checked);
            if (!checked) {
                setValue(emailTrackingConsentId, '');
            }
        },
        [setValue]
    );

    useEffect(() => {
        const searchParams = new URLSearchParams(window.location.search);
        const hasDebugFlag = searchParams.has('debug');
        if (hasDebugFlag) {
            const isDebugFlag = searchParams.get('debug') === 'true';
            setIsDebug(isDebugFlag);
        }

        // TODO: Failure handling
        const returnType = searchParams.get('returnType');
        if (returnType === 'failure') {
            setReturnUrl(RETURN_URLS.failure);
        } else {
            // Add page that the form is on
            const urlWithCurrentPath = new URL(RETURN_URLS.success);
            const fromPage = window.location.pathname;
            urlWithCurrentPath.search = new URLSearchParams({ fromPage }).toString();
            setReturnUrl(urlWithCurrentPath.toString());
        }

        let captcha: CaptchaTicker | undefined;

        const stopWatchingLoad = watchRecaptchaLoad(loadRecaptcha(), RECAPTCHA_LOAD_TIMEOUT_MILLIS, {
            onLoad: () => {
                const container = captchaRef.current;
                if (container == null) {
                    return;
                }
                captchaWidgetId.current = (globalThis as any).grecaptcha.render(container, {
                    sitekey: captchaSiteKey,
                    ...captchaCallbacks,
                });
                captcha = initCaptcha(container, (ts) => {
                    captchaTimestamp.current = ts;
                });
                reapplyCaptchaTimestamp.current = captcha.reapply;
                setCaptchaLoadFailed(false);
            },
            onFailure: (reason) => {
                setCaptchaLoadFailed(true);
                trackCaptchaLoadFailed(reason);
            },
        });

        return () => {
            stopWatchingLoad();
            captcha?.stop();
        };
    }, []);

    const onValidSubmit = useCallback(() => {
        setIsDisabled(true);
        setCaptchaError(false);

        // Widget ids increment across client-side navigations, and a bare `getResponse()` reads
        // widget 0, which belongs to a container an earlier page swap already destroyed.
        const widgetId = captchaWidgetId.current;
        const captchaPassed = widgetId != null && (globalThis as any).grecaptcha.getResponse(widgetId);
        if (captchaPassed) {
            trackSubmit({
                captchaTimestamp: captchaTimestamp.current,
                enquiryType: enquiryTypeId ? getValues(enquiryTypeId) : undefined,
                isDebug,
            });
            reapplyCaptchaTimestamp.current?.();
            formRef.current?.submit();
        } else {
            trackCaptchaIncomplete(widgetId != null);
            setCaptchaError(true);
            setIsDisabled(false);
        }
    }, [trackSubmit, trackCaptchaIncomplete, getValues, isDebug]);

    return (
        <form
            id="contact-form"
            ref={formRef}
            className={styles.contactForm}
            action={actionUrl}
            method="POST"
            onSubmit={handleSubmit(onValidSubmit, trackInvalidSubmit)}
            onFocus={onFormInteraction}
            noValidate
        >
            <input
                type="hidden"
                name="captcha_settings"
                value={`{"keyname":"${captchaSettingsKeyName}","fallback":"true","orgId":"${orgId}","ts":"${captchaTimestamp.current}"}`}
            />
            <input type="hidden" name="oid" value={orgId} />
            <input type="hidden" name="retURL" value={returnUrl} />
            <input type="hidden" name="lead_source" id="lead_source" value={leadSource} />
            <input type="hidden" name={formLocationId} id={formLocationId} value={formLocation} />
            {isDebug && (
                <>
                    <input type="hidden" name="debug" value={1} />
                    <input type="hidden" name="debugEmail" value="owner@ag-grid.com" />
                </>
            )}
            <div className={styles.nameRow}>
                <div className={classnames('input-field', { 'input-error': errors.first_name })}>
                    <label htmlFor="first_name">First Name</label>
                    <input
                        id="first_name"
                        type="text"
                        placeholder="First Name"
                        {...register('first_name', {
                            required: 'First name is required',
                            maxLength: maxLengthRule(MAX_LENGTHS.firstName),
                        })}
                    />
                    <div className={styles.errorContainer}>
                        {errors.first_name && <p className="error">{errors.first_name.message}</p>}
                    </div>
                </div>
                <div className={classnames('input-field', { 'input-error': errors.last_name })}>
                    <label htmlFor="last_name">Last Name</label>
                    <input
                        id="last_name"
                        type="text"
                        placeholder="Last Name"
                        {...register('last_name', {
                            maxLength: maxLengthRule(MAX_LENGTHS.lastName),
                        })}
                    />
                    <div className={styles.errorContainer}>
                        {errors.last_name && <p className="error">{errors.last_name.message}</p>}
                    </div>
                </div>
            </div>
            <div className={classnames('input-field', { 'input-error': errors.company })}>
                <label htmlFor="company">Company</label>
                <input
                    id="company"
                    type="text"
                    placeholder="Company"
                    {...register('company', { maxLength: maxLengthRule(MAX_LENGTHS.company) })}
                />
                <div className={styles.errorContainer}>
                    {errors.company && <p className="error">{errors.company.message}</p>}
                </div>
            </div>
            <div className={classnames('input-field', { 'input-error': errors.email })}>
                <label htmlFor="email">Work email</label>
                <span className={styles.emailInputOuter}>
                    <Icon name="email" />
                    <input
                        id="email"
                        type="email"
                        placeholder="Work email"
                        {...register('email', {
                            required: 'Email is required',
                            maxLength: maxLengthRule(MAX_LENGTHS.email),
                            pattern: {
                                value: /^(?:[a-zA-Z0-9_'^&/+%!-]+(?:\.[a-zA-Z0-9_'^&/+%!-]+)*|"(?:[^"\\]|\\.)+")@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/,
                                message: 'Enter a valid email',
                            },
                        })}
                    />
                </span>
                <div className={styles.errorContainer}>
                    {errors.email && <p className="error">{errors.email.message}</p>}
                </div>
            </div>
            {enquiryTypeId && (
                <div className={classnames('input-field', { 'input-error': errors[enquiryTypeId] })}>
                    <label htmlFor={enquiryTypeId}>Enquiry Type</label>
                    <select
                        id={enquiryTypeId}
                        defaultValue="Sales"
                        {...register(enquiryTypeId, { required: 'Enquiry type is required' })}
                    >
                        {ENQUIRY_TYPE_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                                {option}
                            </option>
                        ))}
                    </select>
                    <div className={styles.errorContainer}>
                        {errors[enquiryTypeId] && (
                            <p className="error">{(errors as any)[enquiryTypeId]?.message as string}</p>
                        )}
                    </div>
                </div>
            )}
            {showPricingFields && (
                <>
                    <div className="input-field">
                        <label htmlFor={productOfInterestId}>Product of interest</label>
                        <select id={productOfInterestId} defaultValue="" {...register(productOfInterestId)}>
                            <option value="" disabled hidden>
                                Please select
                            </option>
                            {PRODUCT_OF_INTEREST_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="input-field">
                        <label htmlFor={applicationAudienceId}>Application audience</label>
                        <select id={applicationAudienceId} defaultValue="" {...register(applicationAudienceId)}>
                            <option value="" disabled hidden>
                                Please select
                            </option>
                            {APPLICATION_AUDIENCE_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </div>
                </>
            )}

            {!hideMessage && (
                <div className={classnames('input-field', { 'input-error': errors[textAreaId] })}>
                    <label htmlFor={textAreaId}>Message</label>
                    <textarea
                        id={textAreaId}
                        rows={3}
                        wrap="soft"
                        placeholder={messagePlaceholder}
                        {...register(textAreaId as keyof FormValues, {
                            required: !hideMessage && 'Message is required',
                        })}
                    ></textarea>
                    <div className={styles.errorContainer}>
                        {errors[textAreaId] && (
                            <p className="error">{(errors as any)[textAreaId]?.message as string}</p>
                        )}
                    </div>
                </div>
            )}
            <div className={styles.consents}>
                <ConsentCheckbox
                    id={marketingEmailConsentId}
                    label={CONSENT_LABELS.marketingEmail}
                    inputProps={{ value: '1', ...register(marketingEmailConsentId) }}
                />

                <ConsentCheckbox
                    id={franceOrItalyId}
                    label={CONSENT_LABELS.franceOrItaly}
                    inputProps={{
                        name: franceOrItalyId,
                        value: '1',
                        checked: isFranceOrItaly,
                        onChange: handleFranceOrItalyChange,
                    }}
                />

                {isFranceOrItaly && (
                    <ConsentCheckbox
                        id={emailTrackingConsentId}
                        label={CONSENT_LABELS.emailTracking}
                        nested
                        inputProps={{ value: '1', ...register(emailTrackingConsentId) }}
                    />
                )}
            </div>

            <div className={classnames('input-field', { 'input-error': captchaError || captchaLoadFailed })}>
                <div ref={captchaRef} className="g-recaptcha" />
                <div className={styles.errorContainer}>
                    {captchaLoadFailed ? (
                        <p className="error">
                            Our reCAPTCHA spam check couldn't load, so this form can't be sent. Please email us at{' '}
                            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> instead.
                        </p>
                    ) : (
                        captchaError && <p className="error">Please click on the reCAPTCHA checkbox</p>
                    )}
                </div>
            </div>
            <ProcessingNotice />
            <input
                id="submit-contact-form"
                className={classnames('button-primary', styles.submitButton, { disabled: isDisabled })}
                type="submit"
                value={submitLabel || 'Send us a message'}
            />
            <p>
                For technical support, visit our{' '}
                <a
                    href="https://ag-grid.zendesk.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.supportLink}
                >
                    Zendesk portal
                </a>
            </p>
        </form>
    );
};
