package com.solidtech.api;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.members;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;
import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMember;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvent;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import jakarta.persistence.Entity;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.data.repository.Repository;
import org.springframework.stereotype.Controller;

/**
 * The module and money rules of {@code AGENTS.md}, checked on the compiled classes, so a breach
 * fails the build instead of waiting for a reviewer to see it. Needs no Spring context or database.
 */
@AnalyzeClasses(
        packages = "com.solidtech.api",
        importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    private static final String PACKAGE_PRIVATE_REASON =
            "only a module's service and the types it returns are public"
                    + " (apps/api/AGENTS.md, Module rules)";

    @ArchTest
    static final ArchRule entitiesArePackagePrivate =
            classes()
                    .that()
                    .areAnnotatedWith(Entity.class)
                    .should()
                    .bePackagePrivate()
                    .because(PACKAGE_PRIVATE_REASON);

    // Spring Data interfaces, and hand-written classes such as VariantSearchQuery.
    @ArchTest
    static final ArchRule repositoriesArePackagePrivate =
            classes()
                    .that()
                    .areAssignableTo(Repository.class)
                    .or()
                    .areAnnotatedWith(org.springframework.stereotype.Repository.class)
                    .should()
                    .bePackagePrivate()
                    .because(PACKAGE_PRIVATE_REASON);

    @ArchTest
    static final ArchRule controllersArePackagePrivate =
            classes()
                    .that()
                    .areMetaAnnotatedWith(Controller.class)
                    .should()
                    .bePackagePrivate()
                    .because(PACKAGE_PRIVATE_REASON);

    // (**) makes every package a module. (*).. would make platform one module, and that is always
    // in a cycle with staff: platform.security uses StaffService, which uses platform.web.
    @ArchTest
    static final ArchRule modulesHaveNoCycles =
            slices().matching("com.solidtech.api.(**)")
                    .namingSlices("module $1")
                    .should()
                    .beFreeOfCycles()
                    .because(
                            "modules never depend on each other in a cycle"
                                    + " (apps/api/AGENTS.md, Module rules)");

    @ArchTest
    static final ArchRule noFloatingPointTypes =
            members()
                    .should(notUseFloatOrDouble())
                    .because(
                            "money is BigDecimal, never a float or double"
                                    + " (AGENTS.md, Non-negotiable rules;"
                                    + " apps/api/AGENTS.md, Data and money)");

    @Test
    void floatAndDoubleAreFoundInFieldsParametersReturnTypesGenericsAndArrays() {
        JavaClasses sample = new ClassFileImporter().importClasses(FloatingPointSample.class);

        List<String> violations =
                noFloatingPointTypes.evaluate(sample).getFailureReport().getDetails();

        assertThat(violations)
                .hasSize(5)
                .anyMatch(line -> line.contains(".floatField> uses float in"))
                .anyMatch(line -> line.contains(".listField> uses java.lang.Double in"))
                .anyMatch(line -> line.contains(".arrayField> uses double in"))
                .anyMatch(
                        line -> line.contains(".parameter(java.lang.Float)> uses java.lang.Float"))
                .anyMatch(line -> line.contains(".returnType()> uses double in"))
                .allMatch(line -> line.contains("(ArchitectureTest.java:"));
    }

    private static ArchCondition<JavaMember> notUseFloatOrDouble() {
        return new ArchCondition<>("not use float or double in a field, parameter or return type") {
            @Override
            public void check(JavaMember member, ConditionEvents events) {
                // Includes type arguments and the element type of arrays.
                for (JavaClass type : member.getAllInvolvedRawTypes()) {
                    if (isFloatOrDouble(type)) {
                        String message =
                                ConditionEvent.createMessage(member, "uses " + type.getName());
                        events.add(SimpleConditionEvent.violated(member, message));
                    }
                }
            }
        };
    }

    private static boolean isFloatOrDouble(JavaClass type) {
        return type.isEquivalentTo(float.class)
                || type.isEquivalentTo(Float.class)
                || type.isEquivalentTo(double.class)
                || type.isEquivalentTo(Double.class);
    }

    /** Every place a float or double can hide, and one BigDecimal that is fine. */
    @SuppressWarnings("unused")
    private static class FloatingPointSample {
        float floatField;
        List<Double> listField;
        double[] arrayField;
        BigDecimal moneyField;

        void parameter(Float value) {}

        double returnType() {
            return 0;
        }
    }
}
