package com.solidtech.api.platform.security;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.CookieSerializer.CookieValue;

/** The SESSION cookie's flags, and the dev-only switch that drops Secure. */
class SessionCookieTest {

    @Test
    void theSessionCookieIsSecureHttpOnlyAndStrictByDefault() {
        Cookie cookie = writeWith(true);

        assertThat(cookie.getSecure()).isTrue();
        assertThat(cookie.isHttpOnly()).isTrue();
        assertThat(cookie.getAttribute("SameSite")).isEqualTo("Strict");
    }

    @Test
    void developersCanDropSecureForAPhoneOnPlainHttp() {
        Cookie cookie = writeWith(false);

        assertThat(cookie.getSecure()).isFalse();
        assertThat(cookie.isHttpOnly()).isTrue();
        assertThat(cookie.getAttribute("SameSite")).isEqualTo("Strict");
    }

    private static Cookie writeWith(boolean secure) {
        CookieSerializer serializer = new SecurityConfig().sessionCookieSerializer(secure);
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();

        serializer.writeCookieValue(new CookieValue(request, response, "session-id"));

        return response.getCookie("SESSION");
    }
}
