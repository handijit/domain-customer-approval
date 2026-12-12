// Every sentence a user or a customer reads, in Turkish, in one place (data contract §14). A
// program passes `texts` to replace any of them; `{name}` marks a value filled in.

const CUSTOMER_APPROVAL_TEXTS = {
  request: {
    failed: "Onay isteği kaydedilemedi.",
    subjectInvalid:
      "Onayın hangi kayıt için istendiği belli değil; kaydı yeniden açıp deneyin.",
    partyInvalid: "Müşteri kaydı tanınmadı; müşteriyi listeden yeniden seçin.",
    modeInvalid: "Onayın kodla mı kodsuz mu alınacağını seçin.",
    channelInvalid: "Onay isteğinin kanalını seçin.",
    codeChannel:
      "Kodlu onay isteği SMS, WhatsApp ya da e-postayla gönderilir; bu kanallardan birini seçin.",
    recipientRequired:
      "Onay kodunun gideceği telefon numarasını ya da e-posta adresini yazın.",
    recipientInvalid: "Telefon numarasını ya da e-posta adresini kontrol edin.",
    recipientTypeInvalid: "Alıcı türü bireysel ya da tacir olmalı.",
    linesRequired: "Onay istenecek en az bir kalem seçin.",
    tooManyLines: "Bir onay isteğinde en çok {max} kalem olabilir.",
    lineInvalid: "{position}. kalem tanınmadı; iş emrini yeniden açıp deneyin.",
    lineTwice: "{position}. kalem istekte iki kez var.",
    labelRequired: "{position}. kalemin açıklamasını yazın.",
    labelTooLong:
      "{position}. kalemin açıklaması en çok {max} karakter olabilir.",
    amountInvalid:
      "{position}. kalemin tutarı geçersiz; sıfır ya da daha büyük bir tutar yazın.",
    totalTooLarge: "Kalemlerin toplamı çok büyük.",
    currencyInvalid: "Onay isteği şimdilik yalnız Türk lirasıyla yapılır.",
    noteTooLong: "Not en çok {max} karakter olabilir.",
    attachmentsInvalid: "Mesaj ekleri tanınmadı; ekleri yeniden seçin.",
    notFound: "Onay isteği bulunamadı; listeyi yenileyip yeniden seçin.",
  },
  status: {
    answered:
      "Bu isteğin yanıtı kaydedildi; yanıt sonradan değiştirilemez. Değişiklik için yeni onay isteği açın.",
    locked:
      "{max} kez yanlış kod girildiği için istek kilitlendi. Yeni onay isteği gönderin.",
    expired:
      "Onay kodunun {hours} saatlik süresi doldu. Yeni onay isteği gönderin.",
    withdrawn: "Bu onay isteği geri alındı.",
    superseded:
      "Bu isteğin yerine yenisi gönderildi; yanıtı yeni isteğe girin.",
  },
  answer: {
    failed: "Müşteri yanıtı kaydedilemedi.",
    codeRequired: "Müşterinin ilettiği altı haneli onay kodunu yazın.",
    codeMalformed: "Onay kodu altı rakamdan oluşur.",
    codeless: "Bu istek kodsuz yapıldı; yanıtı kodsuz kaydedin.",
    codeNeeded:
      "Bu istek onay koduyla yapıldı; yanıtı müşterinin ilettiği kodla kaydedin. Kodsuz almak için isteği kodsuz olarak yeniden açın.",
    replyChannelInvalid: "Yanıtın hangi kanaldan geldiğini seçin.",
    responderRequired: "Yanıtlayan kişinin adını yazın.",
    responderTooLong: "Yanıtlayanın adı en çok {max} karakter olabilir.",
    contactTooLong:
      "Yanıtlayanın iletişim bilgisi en çok {max} karakter olabilir.",
    respondedAtInvalid: "Yanıt zamanı geçersiz.",
    respondedAtBefore: "Yanıt zamanı onay isteğinden önce olamaz.",
    respondedAtFuture: "Yanıt zamanı ileri bir an olamaz.",
    linesMissing:
      "Her kalem için bir sonuç seçin: {positions}. kalemin sonucu yok.",
    lineUnknown: "Yanıttaki bir kalem bu istekte yok; isteği yeniden açın.",
    lineTwice: "{position}. kalem için iki sonuç seçilmiş.",
    outcomeInvalid:
      "{position}. kalem için onay, ret, kısmi ya da erteleme seçin.",
    partialAmount:
      "{position}. kalemde kısmi onay tutarı sıfırdan büyük, kalem tutarından küçük olmalı.",
    amountMismatch: "{position}. kalemin onaylanan tutarı sonuçla uyuşmuyor.",
    noteTooLong: "Not en çok {max} karakter olabilir.",
    wrongCode: "Onay kodu yanlış. {left} deneme hakkı kaldı.",
    wrongCodeLocked:
      "Onay kodu yanlış. {max} yanlış denemeden sonra istek kilitlendi; yeni onay isteği gönderin.",
  },
  evidence: {
    failed: "Kanıt eklenemedi.",
    required: "Eklenecek bir kanıt seçin.",
    tooMany: "Bir seferde en çok {max} kanıt eklenir.",
    kindInvalid: "Kanıt bir dosya ya da bir metin olmalı.",
    fileInvalid: "Kanıt dosyası tanınmadı; dosyayı yeniden ekleyin.",
    fileNameRequired: "Kanıt dosyasının adı yok; dosyayı yeniden ekleyin.",
    mediaTypeRequired: "Kanıt dosyasının türü yok; dosyayı yeniden ekleyin.",
    textRequired: "Kanıt metnini yazın.",
    textTooLong: "Kanıt metni en çok {max} karakter olabilir.",
    resultNotFound: "Yanıt bulunamadı; listeyi yenileyip yeniden seçin.",
  },
  withdraw: {
    reasonRequired: "İsteği neden geri aldığınızı yazın.",
  },
  delivery: {
    noSender:
      "Mesaj gönderimi bu programda bağlı değil; onay isteği kaydedildi ama mesaj gitmedi.",
    portFailed: "Mesaj gönderilemedi: {reason}",
  },
  message: {
    subject: "{company} onay isteği",
    subjectNoCompany: "Onay isteği",
    greeting: "{company}: Aşağıdaki işler için onayınızı rica ederiz.",
    greetingNoCompany: "Aşağıdaki işler için onayınızı rica ederiz.",
    line: "{position}) {label}: {amount}",
    total: "Toplam: {amount}",
    code: "Onay kodu: {code} ({hours} saat geçerlidir)",
    replyWithCode:
      "Onayladığınız kalem numaralarını ve onay kodunu bize yazın ya da telefonda söyleyin.",
    replyWithoutCode:
      "Onayladığınız kalem numaralarını bize yazın ya da telefonda söyleyin.",
  },
} as const;

/** The module's sentences. */
type CustomerApprovalTexts = {
  readonly [Group in keyof typeof CUSTOMER_APPROVAL_TEXTS]: {
    readonly [Key in keyof (typeof CUSTOMER_APPROVAL_TEXTS)[Group]]: string;
  };
};

/** Any of the sentences replaced, group by group. */
type CustomerApprovalTextOverrides = {
  readonly [Group in keyof CustomerApprovalTexts]?: Partial<
    CustomerApprovalTexts[Group]
  >;
};

export { CUSTOMER_APPROVAL_TEXTS };
export type { CustomerApprovalTextOverrides, CustomerApprovalTexts };
