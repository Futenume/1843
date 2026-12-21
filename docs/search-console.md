# 夢筆を Google の検索に出す（Search Console への登録）

夢筆のサイト **https://futenume.github.io/1843/** を、Google で検索したときに見つけてもらいやすくするための手順です。**お金はかかりません**（今の GitHub Pages のアドレスのままです。独自のドメインも買いません）。

サイトの側で用意できることは、先に済ませてあります。Google のアカウントでログインして行う所は、本人にしかできないので、下の「手順」にまとめました。

## サイトの側で済ませてあること

- **検索結果に出る題と説明文**：ページの題（`<title>`）は「夢筆（ゆめふで）— 小説執筆スタジオ」です。説明文（`<meta name="description">`）には、何ができるアプリかを 2 文で書いています。
- **正式なアドレス**（`<link rel="canonical">`）：`https://futenume.github.io/1843/` です。`…/1843/index.html` や 1 ファイル版（`…/dist/tsuzuri.html`）で開いても、同じページの正式なアドレスはこれだと伝えるためです。
- **共有されたときの表示**（OGP）：SNS などにアドレスを貼ったときに、題・説明・アイコンの絵を出してもらうための情報です。Facebook などで使われる決まりで、実際にどう表示するかは、それぞれのサービスが決めます。
- **サイトマップ**（`https://futenume.github.io/1843/sitemap.xml`）：夢筆のページ（アプリとプライバシーポリシー）の一覧です。下の手順 5 で Google に知らせます。
- **検索に載るのを止める設定はありません**：どのページにも `noindex` は書いていません。
- **Google の検査ツールで確かめました**：Lighthouse（13.7.0）の SEO の検査で、アプリのページもプライバシーポリシーのページも満点でした（手元の写しで確かめました）。「構造化データ」は人が見て確かめる項目で、夢筆には入れていません。

### robots.txt を置かない理由

robots.txt は、ドメインのいちばん上（`https://futenume.github.io/robots.txt`）から読まれるファイルです。夢筆は GitHub Pages の「プロジェクトのサイト」で、`https://futenume.github.io/1843/` の下にあります。このリポジトリに robots.txt を置いても `…/1843/robots.txt` になり、読まれません。そのため、サイトマップは robots.txt ではなく、手順 5 で Search Console から直接知らせます。

- ドメインのいちばん上のサイトは、`Futenume.github.io` という名前のリポジトリから作られます。この作業で見える範囲には、そのリポジトリはありませんでした。
- ドメインのいちばん上に robots.txt が無いとき（見つからないとき）、Lighthouse は「当てはまらない」として扱います。検索に載るのを止めることにはなりません。

### プライバシーポリシーのページの通信の決まり

Lighthouse は robots.txt を「そのページとして」読みに行きます。プライバシーポリシーのページは、何も読みに行かない決まり（CSP）にしていたため、検査の robots.txt の項目だけが止まっていました。同じサイトの中だけ読める決まり（`connect-src 'self'`）を足して、検査が通るようにしました。このページではスクリプトが一切動かないので、ページが自分で何かを読みに行くことはありません。

## 手順（はじめの 1 回だけ）

1. **夢筆の新しい版を公開してから始めます**：サイトマップと、題・説明文が入った版です。
2. **Search Console を開いて、ログインします**：Chrome で次のアドレスを開き、ふだん使っている Google アカウントでログインします。
   ```
   https://search.google.com/search-console
   ```
3. **サイトを登録します**：登録のしかたが 2 つ出たら、**アドレス全体（`https://` から）を入れる方**を選び、次のとおり入れます。最後の `/` まで同じにします。
   ```
   https://futenume.github.io/1843/
   ```
   - 英語の説明では、こちらは「URL-prefix」と呼ばれています。
   - もう一方の、ドメインの名前だけを入れる方（英語では「Domain」）は使えません。この方法では DNS の設定で確認しますが、`github.io` は GitHub のドメインなので、DNS の設定は変えられないためです。
4. **持ち主の確認をします**：確認のしかたの中から、**ページの頭に 1 行を書き足す方法**を選びます（英語の説明では「META」と呼ばれる方法です。画面の名前は確かめられていないので、見つからないときは、画面に出ている選び方をそのまま教えてください）。すると、`<meta` で始まる 1 行が出ます。
   - この 1 行をコピーして、Claude に送ってください（チャットに貼るだけで大丈夫です）。ページに書いて公開するものなので、秘密のものではありません。
   - Claude がページの頭に書き足し、公開してよいかを聞きます。
   - 公開が済んだら、Search Console の画面に戻って、確認のボタンを押します。
   - 確認は、ページにこの 1 行があることで行われます。確認が済んだあとも、この 1 行は消さずに残します。
   - 2026-12-21：本人が Search Console で出した 1 行（`<meta name="google-site-verification" …>`）を、アプリのページ（`index.html`）の頭に書き足しました。
5. **サイトマップを知らせます**：確認が済んだら、Search Console のサイトマップを送る所で `sitemap.xml` を入れて送ります。アドレス全体は次のとおりです。
   ```
   https://futenume.github.io/1843/sitemap.xml
   ```

## そのあと

- **出るかどうか・何番目に出るかは、Google が決めます**。説明文は「検索結果に使われることがある」もの、正式なアドレスは「これを出してほしい」というお願いです。どのアドレスを正式とするかも、最後は Google が選びます。順番の決め方は公開されていません。
- **Search Console で分かること**：ページが Google に登録されたかどうか、Google が最後に読みに来た日、検索で表示された回数・押された回数・平均の順位などです。
- **見つけてもらいやすくするには**：ほかのサイトや SNS から夢筆へのリンクがあると、見つけてもらいやすくなります。
- ページを足したときは、`sitemap.xml` にも足します。

## 参考にした資料

- [Google Site Verification API](https://developers.google.com/site-verification/)（API の説明 `https://www.googleapis.com/discovery/v1/apis/siteVerification/v1/rest` を読みました）
  - For sites, 'FILE' or 'META' methods may be used. For domains, only 'DNS' may be used.
  - For META, the token should be placed in the HEAD tag of the default page that is loaded for the site.
- [Google Search Console API](https://developers.google.com/webmaster-tools/about)（API の説明 `https://searchconsole.googleapis.com/$discovery/rest?version=v1` を読みました）
  - 登録のしかた：`http://www.example.com/` for a URL-prefix property, or `sc-domain:example.com` for a Domain property
  - サイトマップを送る `sitemaps.submit`（Submits a sitemap for a site.）
  - 登録されたかを調べる `urlInspection.index.inspect`（verdict・lastCrawlTime、googleCanonical: The URL of the page that Google selected as canonical）
  - 検索での数字 `searchanalytics.query`（impressions・clicks・ctr・position）
- Google の検査ツール Lighthouse（[GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse)。13.7.0 を手元で動かし、ソースも読みました）
  - SEO の検査の項目：is-crawlable・document-title・meta-description・http-status-code・link-text・crawlable-anchors・robots-txt・image-alt・hreflang・canonical（structured-data は人が見て確かめる項目）
  - `is-crawlable`：`noindex` の meta と X-Robots-Tag を調べます。
  - `robots-txt`：`new URL('/robots.txt', …)` でドメインのいちばん上のものを読みます。4xx（見つからない）のときは、当てはまらない扱いです。読み込みは `Network.loadNetworkResource` にページの frameId を渡して行います。
  - `meta-description`：Meta descriptions may be included in search results to concisely summarize page content.
  - `canonical`：Canonical links suggest which URL to show in search results.（絶対のアドレスで書く・ドメインのいちばん上を指さない）
- [MDN「Robots.txt」](https://developer.mozilla.org/docs/Glossary/Robots.txt)：A robots.txt is a file that is usually placed in the root of a website
- [MDN「SEO」](https://developer.mozilla.org/docs/Glossary/SEO)：big search engines keep result ranking as a trade secret／You get most traffic when other established sites link to your site.
- [GitHub Docs「What is GitHub Pages?」](https://docs.github.com/pages/getting-started-with-github-pages/what-is-github-pages)：プロジェクトのサイトは `<owner>.github.io/<repositoryname>`、ユーザーのサイトは `<owner>.github.io` という名前のリポジトリから作られます。
- [The Open Graph protocol](https://ogp.me/)：必ず書く 4 つ（og:title・og:type・og:image・og:url）、og:description は one to two sentence、og:image を書くなら og:image:alt も、何も指定のないページは型 website
- [jekyll-sitemap](https://github.com/jekyll/jekyll-sitemap)（a sitemaps.org compliant sitemap）：`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` と `<url><loc>`、`/index.html` は `/` と書きます。
