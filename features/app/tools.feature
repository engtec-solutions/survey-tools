Feature: A site of separate surveying tools
  As a surveyor
  I want one tool for each method, which share my traverse
  So that I use the method I need and can compare the two

  Scenario: The site has a tool for each method
    Then the tools are:
      | id                  | title                  |
      | bowditch            | Bowditch traverse      |
      | least-squares       | Least squares traverse |
      | grid-transformation | Grid transformation    |
    And every tool has a page with its title
    And the built site has the version of the calculator and the commit
    And the site without a build says "dev"

  Scenario: Bowditch shows only Bowditch results
    Given the example "link-traverse"
    When I use the "bowditch" tool
    Then the result tabs are "Summary, Coordinates, Angles, Corrections"
    And the results do not mention "variance|residual|ellipse|least squares"
    And the export does not mention "variance|residual|ellipse|least squares"

  Scenario: Least squares shows only least squares results
    Given the example "link-traverse"
    When I use the "least-squares" tool
    Then the result tabs are "Summary, Coordinates, Residuals"
    And the results do not mention "bowditch|accuracy ratio"
    And the export does not mention "bowditch|accuracy ratio"

  Scenario: A traverse goes from one tool to the other
    Given the example "loop-traverse"
    When the traverse is kept on the device and read again
    Then nothing in the traverse has changed

  Scenario: A traverse that was kept before a setting existed is still read
    Given the example "link-traverse"
    When the traverse was kept without "residual_limit"
    Then nothing in the traverse has changed

  Scenario: Kept data that cannot be read is ignored
    Given the kept text is "{broken"
    Then no traverse is read

  Scenario: The settings that a tool does not show cannot stop it
    Given the example "link-traverse"
    When I enter "wrong" in "settings.k"
    And I use the "least-squares" tool
    Then the traverse is "done"
