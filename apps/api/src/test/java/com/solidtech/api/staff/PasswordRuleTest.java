package com.solidtech.api.staff;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Pure unit tests for the demo password rule (SET-1 #89). */
class PasswordRuleTest {

    @Test
    void acceptsCompliantPasswordsUpToBcryptLimit() {
        assertThat(PasswordRule.isMetBy("Desk-Lamp-42!")).isTrue();
        assertThat(PasswordRule.isMetBy("Aa1!" + "a".repeat(68))).isTrue();
    }

    @Test
    void rejectsPasswordsMissingAnyRequiredCharacterClassOrLength() {
        for (String weak :
                new String[] {
                    null,
                    "",
                    "Short1!",
                    "alllower1!",
                    "ALLUPPER1!",
                    "NoDigits!!",
                    "NoSymbol12",
                    "SpaceOnly1 A",
                    "Aa1!" + "a".repeat(69),
                    "Aa1!" + "é".repeat(35)
                }) {
            assertThat(PasswordRule.isMetBy(weak)).as("password: %s", weak).isFalse();
        }
    }
}
