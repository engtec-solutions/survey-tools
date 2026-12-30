Feature: Degrees, minutes and seconds
  As a surveyor
  I want angles read and shown as degrees, minutes and seconds
  So that they match my field book

  Scenario Outline: An angle is read
    When the angle "<angle>" is read
    Then it is <degrees> decimal degrees

    Examples:
      | angle       | degrees       |
      | 0 00 00     | 0.0           |
      | 90 30 00    | 90.5          |
      | 123 45 36   | 123.76        |
      | 359 59 59.9 | 359.999972222 |

  Scenario Outline: An angle is shown to 1 decimal place of a second
    When the angle "<angle>" is shown
    Then the text is <text>

    Examples:
      | angle       | text         |
      | 0 00 00     | 0°00'00.0"   |
      | 5 04 03.2   | 5°04'03.2"   |
      | 123 45 36   | 123°45'36.0" |

  Scenario Outline: Rounding never shows 60 seconds or 360 degrees
    When the angle "<angle>" is shown
    Then the text is <text>

    Examples:
      | angle        | text        |
      | 44 59 59.97  | 45°00'00.0" |
      | 10 20 59.96  | 10°21'00.0" |
      | 359 59 59.96 | 0°00'00.0"  |
      | 359 59 60    | 0°00'00.0"  |
